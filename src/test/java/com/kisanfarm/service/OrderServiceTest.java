package com.kisanfarm.service;

import com.kisanfarm.dao.OrderDao;
import com.kisanfarm.dao.PaymentDao;
import com.kisanfarm.dao.ProductDao;
import com.kisanfarm.model.Order;
import com.kisanfarm.model.Payment;
import com.kisanfarm.model.Product;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class OrderServiceTest {

    @Mock private ProductDao productDao;
    @Mock private OrderDao orderDao;
    @Mock private PaymentDao paymentDao;
    @Mock private PaymentProvider paymentProvider;
    @Mock private DeliveryService deliveryService;
    @Mock private ShipmentService shipmentService;

    private OrderService service() {
        OrderService os = new OrderService(productDao, orderDao, paymentDao, paymentProvider, deliveryService, shipmentService);
        ReflectionTestUtils.setField(os, "deliveryCharge", BigDecimal.ZERO);
        ReflectionTestUtils.setField(os, "freeDeliveryThreshold", BigDecimal.ZERO);
        return os;
    }

    private Product approvedProduct(long id, String name, String price) {
        Product p = new Product();
        p.setId(id);
        p.setName(name);
        p.setApprovalStatus("APPROVED");
        p.setStockQuantity(10);
        p.setPrice(new BigDecimal(price));
        p.setDiscountPercent(BigDecimal.ZERO);
        return p;
    }

    @Test
    void razorpayCheckoutRejectsAmountsBelowMinimumBeforeSavingOrder() {
        Product product = approvedProduct(1L, "Oil seed", "1.00");
        product.setDiscountPercent(new BigDecimal("10.00"));
        when(productDao.findById(1L)).thenReturn(Optional.of(product));
        when(paymentProvider.name()).thenReturn("razorpay");
        when(deliveryService.checkCartServiceability(eq("123456"), any(), any(), eq(false)))
                .thenReturn(new DeliveryService.CartDeliveryCheckResponse(
                        true, "123456", "City", 1, 0,
                        BigDecimal.ZERO, false, 3, "22 Dec 2026", true, "mock", List.of(), "OK"));

        OrderService orderService = service();

        assertThatThrownBy(() -> orderService.checkout(
                List.of(new OrderService.CartLine(1L, 1)),
                new OrderService.Address("Buyer", "9876543210", "Address", null,
                        "City", "State", "123456")))
                .isInstanceOf(OrderService.CheckoutException.class)
                .hasMessageContaining("minimum order total of ₹1.00");

        verify(orderDao, never()).save(any());
        verify(paymentDao, never()).save(any());
    }

    @Test
    void checkoutChargesExactShippingRateWithNoFreeShipping() {
        Product product = approvedProduct(1L, "Neem Oil", "1000.00");
        when(productDao.findById(1L)).thenReturn(Optional.of(product));
        when(paymentProvider.name()).thenReturn("mock");
        when(paymentProvider.createPayment(any(), eq(new BigDecimal("1079.00")), eq("INR")))
                .thenReturn(new PaymentProvider.CreateResult("pay_1", null));
        when(deliveryService.checkCartServiceability(eq("560001"), any(), eq(new BigDecimal("1000.00")), eq(false)))
                .thenReturn(new DeliveryService.CartDeliveryCheckResponse(
                        true, "560001", "Bengaluru", 1, 0,
                        new BigDecimal("79.00"), false, 3, "22 Dec 2026", true, "mock", List.of(), "OK"));
        when(orderDao.count()).thenReturn(0L);
        when(orderDao.findByOrderNumber("GK10001")).thenReturn(Optional.empty());
        when(orderDao.save(any())).thenReturn(55L);

        OrderService.CheckoutResult res = service().checkout(
                List.of(new OrderService.CartLine(1L, 1)),
                new OrderService.Address("Farmer", "9876543210", "Line 1", null, "Bengaluru", "Karnataka", "560001"),
                "ONLINE"
        );

        assertThat(res.order().getDeliveryCharge()).isEqualByComparingTo("79.00");
        assertThat(res.order().getTotalAmount()).isEqualByComparingTo("1079.00");
        assertThat(res.order().getPaymentMethod()).isEqualTo("ONLINE");
        verify(shipmentService, never()).createShipmentsForConfirmedOrder(any(), any());
    }

    @Test
    void codCheckoutConfirmsOrderDecrementsStockAndCreatesShipment() {
        Product product = approvedProduct(2L, "Hybrid Seeds", "500.00");
        when(productDao.findById(2L)).thenReturn(Optional.of(product));
        when(deliveryService.checkCartServiceability(eq("411038"), any(), eq(new BigDecimal("500.00")), eq(true)))
                .thenReturn(new DeliveryService.CartDeliveryCheckResponse(
                        true, "411038", "Pune", 1, 0,
                        new BigDecimal("49.00"), false, 2, "21 Dec 2026", true, "mock", List.of(), "OK"));
        when(orderDao.count()).thenReturn(1L);
        when(orderDao.findByOrderNumber("GK10002")).thenReturn(Optional.empty());
        when(orderDao.save(any())).thenReturn(77L);
        when(orderDao.findItems(77L)).thenReturn(List.of());

        OrderService.CheckoutResult res = service().checkout(
                List.of(new OrderService.CartLine(2L, 1)),
                new OrderService.Address("Farmer", "9876543210", "Plot 5", null, "Pune", "Maharashtra", "411038"),
                "COD"
        );

        assertThat(res.order().getStatus()).isEqualTo("CONFIRMED");
        assertThat(res.order().getPaymentStatus()).isEqualTo("COD_PENDING");
        assertThat(res.order().getPaymentMethod()).isEqualTo("COD");
        assertThat(res.order().getDeliveryCharge()).isEqualByComparingTo("49.00");
        assertThat(res.order().getTotalAmount()).isEqualByComparingTo("549.00");
        assertThat(product.getStockQuantity()).isEqualTo(9);
        verify(shipmentService).createShipmentsForConfirmedOrder(any(Order.class), any());
    }

    @Test
    void codCheckoutRejectsUnserviceableCodPincode() {
        Product product = approvedProduct(2L, "Hybrid Seeds", "500.00");
        when(productDao.findById(2L)).thenReturn(Optional.of(product));
        when(deliveryService.checkCartServiceability(eq("411038"), any(), any(), eq(true)))
                .thenReturn(new DeliveryService.CartDeliveryCheckResponse(
                        true, "411038", "Pune", 1, 0,
                        new BigDecimal("49.00"), false, 2, "21 Dec 2026", false, "shiprocket", List.of(), "OK"));

        assertThatThrownBy(() -> service().checkout(
                List.of(new OrderService.CartLine(2L, 1)),
                new OrderService.Address("Farmer", "9876543210", "Plot 5", null, "Pune", "Maharashtra", "411038"),
                "COD"))
                .isInstanceOf(OrderService.CheckoutException.class)
                .hasMessageContaining("Cash on Delivery is not available");

        verify(orderDao, never()).save(any());
    }

    @Test
    void confirmPaymentTriggersShipmentCreation() {
        Order order = new Order();
        order.setId(88L);
        order.setOrderNumber("GK10008");
        order.setStatus("PENDING");
        order.setPaymentStatus("PENDING");
        order.setPaymentMethod("ONLINE");

        Payment payment = new Payment();
        payment.setId(9L);
        payment.setOrderId(88L);
        payment.setStatus("PENDING");
        payment.setProviderOrderId("rzp_order_1");

        when(orderDao.findByOrderNumber("GK10008")).thenReturn(Optional.of(order));
        when(paymentDao.findByOrderId(88L)).thenReturn(Optional.of(payment));
        when(paymentProvider.verifyPayment(any(), eq("rzp_order_1"))).thenReturn(true);
        when(orderDao.findItems(88L)).thenReturn(List.of());

        Order confirmed = service().confirmPayment("GK10008", "rzp_pay_1", "sig_1");

        assertThat(confirmed.getStatus()).isEqualTo("CONFIRMED");
        assertThat(confirmed.getPaymentStatus()).isEqualTo("SUCCESS");
        ArgumentCaptor<Order> orderCaptor = ArgumentCaptor.forClass(Order.class);
        verify(shipmentService).createShipmentsForConfirmedOrder(orderCaptor.capture(), any());
        assertThat(orderCaptor.getValue().getOrderNumber()).isEqualTo("GK10008");
    }
}
