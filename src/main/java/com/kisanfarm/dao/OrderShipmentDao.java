package com.kisanfarm.dao;

import com.kisanfarm.model.OrderShipment;

import java.util.List;
import java.util.Map;
import java.util.Optional;

public interface OrderShipmentDao {

    Long save(OrderShipment shipment);

    List<OrderShipment> findByOrderId(Long orderId);

    Optional<OrderShipment> findById(Long id);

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

    void linkOrderItemToShipment(Long orderItemId, Long shipmentId, Long sellerId);

    Map<Long, Long> findItemShipmentLinks(Long orderId);
}
