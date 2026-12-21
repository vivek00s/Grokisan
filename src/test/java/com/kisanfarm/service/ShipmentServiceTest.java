package com.kisanfarm.service;

import com.kisanfarm.dao.OrderDao;
import com.kisanfarm.dao.OrderShipmentDao;
import com.kisanfarm.dao.ProductDao;
import com.kisanfarm.dao.SellerDao;
import com.kisanfarm.dao.UserDao;
import com.kisanfarm.model.Order;
import com.kisanfarm.model.OrderItem;
import com.kisanfarm.model.OrderShipment;
import com.kisanfarm.model.Product;
import com.kisanfarm.model.Seller;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ShipmentServiceTest {

    @Mock private OrderDao orderDao;
    @Mock private OrderShipmentDao shipmentDao;
    @Mock private ProductDao productDao;
    @Mock private SellerDao sellerDao;
    @Mock private UserDao userDao;
    @Mock private DeliveryProvider deliveryProvider;

    private ShipmentService createService(boolean autoDispatch, String webhookSecret) {
        return new ShipmentService(
                orderDao, shipmentDao, productDao, sellerDao, userDao, deliveryProvider,
                autoDispatch, "411001", "Primary", new BigDecimal("0.5"), webhookSecret);
    }

    @Test
    void createShipmentsForConfirmedOrder_splitsMultiSellerOrderIntoPackages() {
        Order order = new Order();
        order.setId(10L);
        order.setOrderNumber("GK10001");
        order.setUserMobile("9876543210");
        order.setPaymentMethod("ONLINE");
        order.setShipContactName("Buyer Name");
        order.setShipContactMobile("9876543210");
        order.setShipLine1("Line 1");
        order.setShipCity("Bengaluru");
        order.setShipState("Karnataka");
        order.setShipPincode("560048");
        order.setCreatedAt(Instant.now());

        OrderItem adminItem = new OrderItem(100L, 10L, 1L, "Admin Seed", new BigDecimal("100.00"), 1, new BigDecimal("100.00"));
        OrderItem sellerItem = new OrderItem(101L, 10L, 2L, "Seller Tool", new BigDecimal("500.00"), 1, new BigDecimal("500.00"));

        Product p1 = new Product();
        p1.setId(1L);
        p1.setSku("SKU-1");
        p1.setSellerId(null);

        Product p2 = new Product();
        p2.setId(2L);
        p2.setSku("SKU-2");
        p2.setSellerId(7L);

        Seller seller = new Seller();
        seller.setId(7L);
        seller.setBusinessName("Rajkot Agro");
        seller.setBusinessAddress("Market Yard, Rajkot 360001");

        when(shipmentDao.findByOrderId(10L)).thenReturn(List.of());
        when(productDao.findById(1L)).thenReturn(Optional.of(p1));
        when(productDao.findById(2L)).thenReturn(Optional.of(p2));
        when(sellerDao.findById(7L)).thenReturn(Optional.of(seller));
        when(userDao.findByMobile("9876543210")).thenReturn(Optional.empty());
        when(shipmentDao.save(any())).thenReturn(501L, 502L);
        when(deliveryProvider.createShipment(any())).thenReturn(
                new DeliveryProvider.ShipmentResult(
                        true, 111L, 222L, "AWB123", "Delhivery",
                        "READY_TO_SHIP", "https://track.test/AWB123", "14 Nov 2026", null));

        ShipmentService svc = createService(true, "");
        svc.createShipmentsForConfirmedOrder(order, List.of(adminItem, sellerItem));

        ArgumentCaptor<OrderShipment> savedCaptor = ArgumentCaptor.forClass(OrderShipment.class);
        verify(shipmentDao, times(2)).save(savedCaptor.capture());
        List<OrderShipment> saved = savedCaptor.getAllValues();

        assertThat(saved.get(0).getPackageNumber()).isEqualTo("GK10001-S1");
        assertThat(saved.get(0).getPickupLocation()).isEqualTo("Primary");
        assertThat(saved.get(1).getPackageNumber()).isEqualTo("GK10001-S2");
        assertThat(saved.get(1).getPickupPincode()).isEqualTo("360001");
        assertThat(saved.get(1).getPickupLocation()).isEqualTo("seller_7");

        verify(shipmentDao).linkOrderItemToShipment(100L, 501L, null);
        verify(shipmentDao).linkOrderItemToShipment(101L, 502L, 7L);
        verify(deliveryProvider, times(2)).createShipment(any());
    }

    @Test
    void createShipmentsForConfirmedOrder_doesNotFailWhenProviderThrows() {
        Order order = new Order();
        order.setId(20L);
        order.setOrderNumber("GK10002");
        order.setPaymentMethod("ONLINE");
        order.setCreatedAt(Instant.now());

        OrderItem item = new OrderItem(200L, 20L, 1L, "Seeds", new BigDecimal("50.00"), 1, new BigDecimal("50.00"));
        Product p = new Product();
        p.setId(1L);

        when(shipmentDao.findByOrderId(20L)).thenReturn(List.of());
        when(productDao.findById(1L)).thenReturn(Optional.of(p));
        when(shipmentDao.save(any())).thenReturn(601L);
        when(deliveryProvider.createShipment(any())).thenThrow(new RuntimeException("Shiprocket unreachable"));

        ShipmentService svc = createService(true, "");
        svc.createShipmentsForConfirmedOrder(order, List.of(item));

        verify(shipmentDao).updateDispatchResult(
                eq(601L), eq(null), eq(null), eq(null), eq(null),
                eq("CONFIRMED"), eq(null), eq(null), eq("Shiprocket unreachable"));
    }

    @Test
    void getOrderTracking_mergesLiveTrackingAndRollsUpDeliveredStatus() {
        Order order = new Order();
        order.setId(30L);
        order.setOrderNumber("GK10003");
        order.setStatus("CONFIRMED");
        order.setPaymentStatus("SUCCESS");
        order.setCreatedAt(Instant.now());

        OrderItem item = new OrderItem(300L, 30L, 1L, "Seeds", new BigDecimal("100.00"), 1, new BigDecimal("100.00"));
        OrderShipment shipment = new OrderShipment();
        shipment.setId(701L);
        shipment.setOrderId(30L);
        shipment.setPackageNumber("GK10003");
        shipment.setAwbCode("AWB777");
        shipment.setShipmentId(999L);
        shipment.setDeliveryStatus("IN_TRANSIT");

        when(orderDao.findByOrderNumber("GK10003")).thenReturn(Optional.of(order));
        when(orderDao.findItems(30L)).thenReturn(List.of(item));
        when(shipmentDao.findByOrderId(30L)).thenReturn(List.of(shipment));
        when(shipmentDao.findItemShipmentLinks(30L)).thenReturn(Map.of(300L, 701L));
        when(deliveryProvider.name()).thenReturn("shiprocket");
        when(deliveryProvider.trackShipment("AWB777", 999L)).thenReturn(
                new DeliveryProvider.TrackingResult(
                        true,
                        "DELIVERED",
                        "Delhivery",
                        "AWB777",
                        "11 Nov 2026",
                        "https://shiprocket.co/tracking/AWB777",
                        List.of(new DeliveryProvider.TrackingActivity(
                                "2026-11-11 10:00", "DELIVERED", "Delivered to buyer", "Bengaluru"))
                )
        );

        ShipmentService svc = createService(true, "");
        ShipmentService.OrderTrackingResponse resp = svc.getOrderTracking("GK10003");

        assertThat(resp.orderStatus()).isEqualTo("DELIVERED");
        assertThat(resp.shipments()).hasSize(1);
        assertThat(resp.shipments().get(0).deliveryStatus()).isEqualTo("DELIVERED");
        assertThat(resp.shipments().get(0).stageIndex()).isEqualTo(4);
        assertThat(resp.shipments().get(0).activities()).hasSize(1);
        verify(orderDao).updateStatuses(30L, "DELIVERED", "SUCCESS");
    }

    @Test
    void handleWebhook_validatesSecretAndUpdatesShipment() {
        ShipmentService svc = createService(true, "top-secret-key");

        assertThatThrownBy(() -> svc.handleWebhook("wrong-key", Map.of("awb", "AWB1")))
                .isInstanceOf(SecurityException.class);

        OrderShipment s = new OrderShipment();
        s.setId(801L);
        s.setOrderId(40L);
        s.setPackageNumber("GK10004");
        s.setDeliveryStatus("READY_TO_SHIP");

        Order order = new Order();
        order.setId(40L);
        order.setStatus("CONFIRMED");
        order.setPaymentStatus("SUCCESS");

        OrderShipment updated = new OrderShipment();
        updated.setId(801L);
        updated.setOrderId(40L);
        updated.setPackageNumber("GK10004");
        updated.setDeliveryStatus("OUT_FOR_DELIVERY");

        when(shipmentDao.findByAwbCode("AWB1")).thenReturn(Optional.of(s));
        when(orderDao.findById(40L)).thenReturn(Optional.of(order));
        when(shipmentDao.findByOrderId(40L)).thenReturn(List.of(updated));

        svc.handleWebhook("top-secret-key", Map.of(
                "awb", "AWB1",
                "current_status", "OUT FOR DELIVERY",
                "scans", List.of(Map.of(
                        "date", "2026-11-12 09:00:00",
                        "activity", "Out for delivery",
                        "location", "Pune Hub"
                ))
        ));

        verify(shipmentDao).updateTrackingSnapshot(
                801L, "OUT_FOR_DELIVERY", "Pune Hub", "Out for delivery",
                "2026-11-12 09:00:00", null, null);
        verify(orderDao).updateStatuses(40L, "SHIPPED", "SUCCESS");
    }

    @Test
    void handleWebhook_failsClosedWhenShiprocketSecretMissing() {
        when(deliveryProvider.name()).thenReturn("shiprocket");
        ShipmentService svc = createService(true, "");

        assertThatThrownBy(() -> svc.handleWebhook(null, Map.of("awb", "AWB1")))
                .isInstanceOf(SecurityException.class)
                .hasMessageContaining("not configured");
    }
}
