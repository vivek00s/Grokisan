package com.kisanfarm.model;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * Fulfillment package for an order (one per warehouse / seller).
 * Maps to the 'order_shipments' table via JDBC.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class OrderShipment {
    private Long id;
    private Long orderId;
    private String packageNumber;
    private Long sellerId;
    private String pickupPincode;
    private String pickupLocation;
    private Long shiprocketOrderId;
    private Long shipmentId;
    private String awbCode;
    private String courierName;
    private String deliveryStatus;        // CONFIRMED | READY_TO_SHIP | PICKED_UP | IN_TRANSIT | OUT_FOR_DELIVERY | DELIVERED | CANCELLED | RTO
    private String estimatedDeliveryDate;
    private String trackingUrl;
    private String labelUrl;
    private String manifestUrl;
    private String invoiceUrl;
    private String pickupScheduledAt;
    private BigDecimal weightKg;
    private BigDecimal lengthCm;
    private BigDecimal breadthCm;
    private BigDecimal heightCm;
    private Instant cancelledAt;
    private String cancelReason;
    private String lastLocation;
    private String lastActivity;
    private String lastEventAt;
    private String dispatchError;
    private Instant createdAt;
    private Instant updatedAt;
}
