package com.kisanfarm.service;

import com.kisanfarm.dao.OrderDao;
import com.kisanfarm.dao.PaymentDao;
import com.kisanfarm.dao.ProductDao;
import com.kisanfarm.model.Order;
import com.kisanfarm.model.OrderItem;
import com.kisanfarm.model.Payment;
import com.kisanfarm.model.Product;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Checkout orchestration. The backend is the single source of truth for all
 * prices, pincode serviceability, COD eligibility, and shipping charges.
 *
 * <p>Supports both ONLINE (prepaid via Razorpay/Stripe/Mock) and COD (Cash on
 * Delivery). Shipments are created through {@link ShipmentService} after the
 * database transaction commits so a courier outage never rolls back a paid or
 * confirmed order.
 */
@Service
public class OrderService {

    private final ProductDao productDao;
    private final OrderDao orderDao;
    private final PaymentDao paymentDao;
    private final PaymentProvider paymentProvider;
    private final DeliveryService deliveryService;
    private final ShipmentService shipmentService;

    @Value("${kisanfarm.order.delivery-charge:0.00}")
    private BigDecimal deliveryCharge;

    @Value("${kisanfarm.order.free-delivery-threshold:0.00}")
    private BigDecimal freeDeliveryThreshold;

    public OrderService(ProductDao productDao, OrderDao orderDao, PaymentDao paymentDao,
                        PaymentProvider paymentProvider, DeliveryService deliveryService,
                        ShipmentService shipmentService) {
        this.productDao = productDao;
        this.orderDao = orderDao;
        this.paymentDao = paymentDao;
        this.paymentProvider = paymentProvider;
        this.deliveryService = deliveryService;
        this.shipmentService = shipmentService;
    }

    public static class CheckoutException extends RuntimeException {
        public CheckoutException(String message) { super(message); }
    }

    /** A requested cart line from the frontend: productId + quantity only. */
    public record CartLine(Long productId, int quantity) {}

    /** Delivery/contact details captured before payment. */
    public record Address(String name, String mobile, String line1, String line2,
                          String city, String state, String pincode) {}

    @Transactional
    public CheckoutResult checkout(List<CartLine> lines, Address address) {
        return checkout(lines, address, "ONLINE");
    }

    @Transactional
    public CheckoutResult checkout(List<CartLine> lines, Address address, String rawPaymentMethod) {
        if (lines == null || lines.isEmpty()) throw new CheckoutException("Your cart is empty.");
        validateAddress(address);

        String paymentMethod = normalizePaymentMethod(rawPaymentMethod);
        boolean isCod = "COD".equals(paymentMethod);

        BigDecimal subtotal = BigDecimal.ZERO;
        List<OrderItem> items = new ArrayList<>();
        List<DeliveryService.CartDeliveryItemRequest> deliveryItems = new ArrayList<>();

        for (CartLine line : lines) {
            if (line.quantity() <= 0) continue;
            Product p = productDao.findById(line.productId())
                    .orElseThrow(() -> new CheckoutException("A product in your cart no longer exists."));

            if (!"APPROVED".equals(p.getApprovalStatus())
                    && !(p.getApprovalStatus() == null && p.getSellerId() == null)) {
                throw new CheckoutException("\"" + p.getName() + "\" is not available for purchase.");
            }
            if (!p.isInStock()) {
                throw new CheckoutException("\"" + p.getName() + "\" is out of stock.");
            }
            if (p.getStockQuantity() != null && line.quantity() > p.getStockQuantity()) {
                throw new CheckoutException("Only " + p.getStockQuantity() + " of \"" + p.getName() + "\" available.");
            }

            BigDecimal unit = p.getEffectivePrice();
            BigDecimal lineTotal = unit.multiply(BigDecimal.valueOf(line.quantity()));
            subtotal = subtotal.add(lineTotal);

            OrderItem oi = new OrderItem();
            oi.setProductId(p.getId());
            oi.setProductName(p.getName());
            oi.setUnitPrice(unit);
            oi.setQuantity(line.quantity());
            oi.setLineTotal(lineTotal);
            items.add(oi);
            deliveryItems.add(new DeliveryService.CartDeliveryItemRequest(p.getId(), line.quantity()));
        }

        if (items.isEmpty()) throw new CheckoutException("Your cart is empty.");

        // Authoritative backend delivery serviceability + shipping rate quote.
        BigDecimal delivery = computeDeliveryCharge(address.pincode(), deliveryItems, subtotal, isCod);
        BigDecimal total = subtotal.add(delivery);

        if (!isCod && "razorpay".equals(paymentProvider.name()) && total.compareTo(BigDecimal.ONE) < 0) {
            throw new CheckoutException("Razorpay requires a minimum order total of ₹1.00. Add another item to continue.");
        }

        Order order = new Order();
        order.setOrderNumber(nextOrderNumber());
        order.setUserMobile(address.mobile());
        order.setStatus(isCod ? "CONFIRMED" : "PENDING");
        order.setPaymentStatus(isCod ? "COD_PENDING" : "PENDING");
        order.setPaymentMethod(paymentMethod);
        order.setSubtotal(subtotal);
        order.setDiscountAmount(BigDecimal.ZERO);
        order.setDeliveryCharge(delivery);
        order.setTotalAmount(total);
        order.setShipContactName(address.name());
        order.setShipContactMobile(address.mobile());
        order.setShipLine1(address.line1());
        order.setShipLine2(address.line2());
        order.setShipCity(address.city());
        order.setShipState(address.state());
        order.setShipPincode(address.pincode());

        Long orderId = orderDao.save(order);
        order.setId(orderId);
        orderDao.saveItems(orderId, items);

        if (isCod) {
            Payment payment = new Payment();
            payment.setOrderId(orderId);
            payment.setProvider("cod");
            payment.setProviderPaymentId("COD-" + order.getOrderNumber());
            payment.setProviderOrderId(order.getOrderNumber());
            payment.setStatus("COD_PENDING");
            payment.setAmount(total);
            payment.setCurrency("INR");
            paymentDao.save(payment);

            decrementStock(items);
            List<OrderItem> persistedItems = orderDao.findItems(orderId);
            if (persistedItems == null || persistedItems.isEmpty()) {
                persistedItems = items;
            }
            order.setItems(persistedItems);
            scheduleShipmentCreationAfterCommit(order, persistedItems);
            return new CheckoutResult(order, payment.getProviderPaymentId(), null, "cod");
        }

        PaymentProvider.CreateResult pr = paymentProvider.createPayment(order.getOrderNumber(), total, "INR");

        Payment payment = new Payment();
        payment.setOrderId(orderId);
        payment.setProvider(paymentProvider.name());
        payment.setProviderPaymentId(pr.providerPaymentId());
        payment.setProviderOrderId(pr.providerPaymentId());
        payment.setStatus("PENDING");
        payment.setAmount(total);
        payment.setCurrency("INR");
        payment.setClientSecret(pr.clientSecret());
        paymentDao.save(payment);

        order.setItems(items);
        return new CheckoutResult(order, pr.providerPaymentId(), pr.clientSecret(), paymentProvider.name());
    }

    /** Confirm an online payment (verifies with the provider), finalize order, and dispatch shipments after commit. */
    @Transactional
    public Order confirmPayment(String orderNumber, String providerPaymentId, String signature) {
        Order order = orderDao.findByOrderNumber(orderNumber)
                .orElseThrow(() -> new CheckoutException("Order not found."));
        Payment payment = paymentDao.findByOrderId(order.getId())
                .orElseThrow(() -> new CheckoutException("Payment not found."));

        if ("COD".equalsIgnoreCase(order.getPaymentMethod())) {
            order.setItems(orderDao.findItems(order.getId()));
            return order;
        }

        if ("SUCCESS".equals(payment.getStatus()) && "CONFIRMED".equals(order.getStatus())) {
            order.setItems(orderDao.findItems(order.getId()));
            return order;
        }

        PaymentProvider.Confirmation confirmation =
                new PaymentProvider.Confirmation(providerPaymentId, signature);
        boolean ok = paymentProvider.verifyPayment(confirmation, payment.getProviderOrderId());

        if (!ok) {
            paymentDao.updateStatus(payment.getId(), "FAILED", providerPaymentId, "Verification failed");
            orderDao.updateStatuses(order.getId(), "PENDING", "FAILED");
            throw new CheckoutException("Payment could not be verified.");
        }

        paymentDao.updateStatus(payment.getId(), "SUCCESS", providerPaymentId, null);
        orderDao.updateStatuses(order.getId(), "CONFIRMED", "SUCCESS");

        List<OrderItem> persistedItems = orderDao.findItems(order.getId());
        decrementStock(persistedItems);

        order.setStatus("CONFIRMED");
        order.setPaymentStatus("SUCCESS");
        order.setItems(persistedItems);
        scheduleShipmentCreationAfterCommit(order, persistedItems);
        return order;
    }

    public Order getByNumber(String orderNumber) {
        Order o = orderDao.findByOrderNumber(orderNumber)
                .orElseThrow(() -> new CheckoutException("Order not found."));
        o.setItems(orderDao.findItems(o.getId()));
        return o;
    }

    public List<Order> getOrdersForMobile(String mobile) {
        List<Order> orders = orderDao.findByMobile(mobile);
        for (Order o : orders) o.setItems(orderDao.findItems(o.getId()));
        return orders;
    }

    private BigDecimal computeDeliveryCharge(
            String pincode,
            List<DeliveryService.CartDeliveryItemRequest> deliveryItems,
            BigDecimal subtotal,
            boolean isCod) {
        if (deliveryService != null) {
            try {
                DeliveryService.CartDeliveryCheckResponse quote =
                        deliveryService.checkCartServiceability(pincode, deliveryItems, subtotal, isCod);
                if (!quote.allServiceable()) {
                    throw new CheckoutException(quote.message() != null
                            ? quote.message()
                            : "One or more items cannot be delivered to pincode " + pincode + ".");
                }
                if (isCod && !quote.codAvailable()) {
                    throw new CheckoutException("Cash on Delivery is not available for pincode " + pincode + ". Please pay online.");
                }
                return quote.totalShippingCharge() != null ? quote.totalShippingCharge() : BigDecimal.ZERO;
            } catch (IllegalArgumentException ex) {
                throw new CheckoutException(ex.getMessage());
            } catch (DeliveryProvider.DeliveryServiceException ex) {
                throw new CheckoutException(ex.getMessage());
            }
        }
        // Fallback only if DeliveryService is absent (defensive).
        if (freeDeliveryThreshold != null && freeDeliveryThreshold.signum() > 0
                && subtotal.compareTo(freeDeliveryThreshold) >= 0) {
            return BigDecimal.ZERO;
        }
        return deliveryCharge != null ? deliveryCharge : BigDecimal.ZERO;
    }

    private void decrementStock(List<OrderItem> items) {
        if (items == null) return;
        for (OrderItem it : items) {
            productDao.findById(it.getProductId()).ifPresent(p -> {
                int remaining = Math.max(0, (p.getStockQuantity() != null ? p.getStockQuantity() : 0) - it.getQuantity());
                p.setStockQuantity(remaining);
                if (remaining == 0) p.setStatus("OUT_OF_STOCK");
                productDao.update(p);
            });
        }
    }

    private void scheduleShipmentCreationAfterCommit(Order order, List<OrderItem> items) {
        if (shipmentService == null) return;
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    shipmentService.createShipmentsForConfirmedOrder(order, items);
                }
            });
        } else {
            shipmentService.createShipmentsForConfirmedOrder(order, items);
        }
    }

    private static String normalizePaymentMethod(String raw) {
        if (raw == null || raw.isBlank()) return "ONLINE";
        String m = raw.trim().toUpperCase(Locale.ROOT);
        if ("COD".equals(m) || "CASH_ON_DELIVERY".equals(m)) return "COD";
        return "ONLINE";
    }

    private void validateAddress(Address a) {
        if (a == null) throw new CheckoutException("Delivery address is required.");
        if (isBlank(a.name())) throw new CheckoutException("Contact name is required.");
        if (isBlank(a.mobile()) || a.mobile().replaceAll("\\D", "").length() < 10)
            throw new CheckoutException("A valid mobile number is required.");
        if (isBlank(a.line1())) throw new CheckoutException("Address line is required.");
        if (isBlank(a.city())) throw new CheckoutException("City is required.");
        if (isBlank(a.state())) throw new CheckoutException("State is required.");
        if (isBlank(a.pincode()) || a.pincode().replaceAll("\\D", "").length() != 6)
            throw new CheckoutException("A valid 6-digit pincode is required.");
    }

    private static boolean isBlank(String s) { return s == null || s.trim().isEmpty(); }

    /** Collision-safe sequential order numbers like GK10001, GK10002, ... */
    private String nextOrderNumber() {
        long n = 10001 + orderDao.count();
        String candidate = "GK" + n;
        int attempts = 0;
        while (orderDao.findByOrderNumber(candidate).isPresent() && attempts < 20) {
            n++;
            candidate = "GK" + n;
            attempts++;
        }
        if (attempts >= 20) {
            return "GK" + (System.currentTimeMillis() % 1_000_000_000L);
        }
        return candidate;
    }

    public record CheckoutResult(Order order, String providerPaymentId, String clientSecret, String provider) {}
}
