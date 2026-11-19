package com.kisanfarm.service;

import java.math.BigDecimal;
import java.util.List;

/**
 * Delivery, courier serviceability, shipment creation, and tracking provider abstraction.
 * Implementations: {@link MockDeliveryProvider} (dev) and
 * {@link ShiprocketDeliveryProvider} (production).
 */
public interface DeliveryProvider {

    String name();

    /**
     * Checks whether delivery is available between {@code pickupPincode} and
     * {@code deliveryPincode} and returns estimated transit time and courier rate.
     */
    ServiceabilityResult checkServiceability(ServiceabilityRequest request);

    /**
     * Creates a shipment order with the delivery provider and assigns a courier/AWB.
     */
    ShipmentResult createShipment(CreateShipmentRequest request);

    /**
     * Fetches live transit tracking status and chronological scan activities.
     */
    TrackingResult trackShipment(String awbCode, Long shipmentId);

    record ServiceabilityRequest(
            String pickupPincode,
            String deliveryPincode,
            BigDecimal weightKg,
            boolean cod
    ) {}

    record ServiceabilityResult(
            boolean serviceable,
            String deliveryPincode,
            String city,
            String courierName,
            Integer estimatedDays,
            String estimatedDeliveryDate,
            BigDecimal shippingRate,
            boolean codAvailable,
            String message
    ) {}

    record CreateShipmentItem(
            String name,
            String sku,
            int units,
            BigDecimal sellingPrice
    ) {}

    record CreateShipmentRequest(
            String packageNumber,
            String orderDate,
            String pickupLocation,
            String customerName,
            String addressLine1,
            String addressLine2,
            String city,
            String state,
            String pincode,
            String email,
            String phone,
            boolean cod,
            BigDecimal subTotal,
            BigDecimal weightKg,
            List<CreateShipmentItem> items
    ) {}

    record ShipmentResult(
            boolean dispatched,
            Long shiprocketOrderId,
            Long shipmentId,
            String awbCode,
            String courierName,
            String status,
            String trackingUrl,
            String estimatedDeliveryDate,
            String errorMessage
    ) {}

    record TrackingActivity(
            String timestamp,
            String status,
            String activity,
            String location
    ) {}

    record TrackingResult(
            boolean found,
            String currentStatus,
            String courierName,
            String awbCode,
            String estimatedDeliveryDate,
            String trackingUrl,
            List<TrackingActivity> activities
    ) {}

    class DeliveryServiceException extends RuntimeException {
        public DeliveryServiceException(String message) { super(message); }
    }

    /** Maps raw courier/Shiprocket status strings into canonical lifecycle statuses. */
    static String normalizeStatus(String raw) {
        if (raw == null || raw.isBlank()) return "CONFIRMED";
        String u = raw.trim().toUpperCase().replace('_', ' ').replace('-', ' ');
        if (u.contains("DELIVERED") && !u.contains("UNDELIVERED") && !u.contains("OUT FOR")) {
            return "DELIVERED";
        }
        if (u.contains("OUT FOR DELIVERY") || u.equals("OFD")) {
            return "OUT_FOR_DELIVERY";
        }
        if (u.contains("RTO") || u.contains("RETURN")) {
            return "RTO";
        }
        if (u.contains("CANCEL")) {
            return "CANCELLED";
        }
        if (u.contains("TRANSIT") || u.contains("REACHED") || u.contains("DISPATCHED") || u.equals("SHIPPED")) {
            return "IN_TRANSIT";
        }
        if (u.contains("PICKED UP") || u.contains("PICKUP COMPLETED")) {
            return "PICKED_UP";
        }
        if (u.contains("READY TO SHIP") || u.contains("AWB ASSIGNED") || u.contains("PICKUP SCHEDULED") || u.contains("MANIFEST")) {
            return "READY_TO_SHIP";
        }
        return "CONFIRMED";
    }
}
