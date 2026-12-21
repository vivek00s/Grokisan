package com.kisanfarm.dao;

import com.kisanfarm.model.OrderShipment;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

public interface OrderShipmentDao {

    record ShipmentEvent(
            Long id,
            Long shipmentId,
            String status,
            String activity,
            String location,
            String eventAt,
            String source,
            Instant createdAt
    ) {}

    Long save(OrderShipment shipment);

    List<OrderShipment> findByOrderId(Long orderId);

    List<OrderShipment> findBySellerId(Long sellerId);

    List<OrderShipment> findAll();

    Optional<OrderShipment> findById(Long id);

    Optional<OrderShipment> findByPackageNumber(String packageNumber);

    Optional<OrderShipment> findByAwbCode(String awbCode);

    Optional<OrderShipment> findByShiprocketOrderId(Long shiprocketOrderId);

    int updateDispatchResult(
            Long id,
            Long shiprocketOrderId,
            Long shipmentId,
            String awbCode,
            String courierName,
            String deliveryStatus,
            String trackingUrl,
            String estimatedDeliveryDate,
            String dispatchError
    );

    int updateTrackingSnapshot(
            Long id,
            String deliveryStatus,
            String lastLocation,
            String lastActivity,
            String lastEventAt,
            String trackingUrl,
            String estimatedDeliveryDate
    );

    int updateLabelUrl(Long id, String labelUrl);

    int updateManifestUrl(Long id, String manifestUrl);

    int updateInvoiceUrl(Long id, String invoiceUrl);

    int updatePickupScheduled(Long id, String pickupScheduledAt, String deliveryStatus);

    int markCancelled(Long id, String reason);

    void recordEvent(Long shipmentId, String status, String activity, String location, String eventAt, String source);

    List<ShipmentEvent> findEventsByShipmentId(Long shipmentId);

    void linkOrderItemToShipment(Long orderItemId, Long shipmentId, Long sellerId);

    Map<Long, Long> findItemShipmentLinks(Long orderId);
}
