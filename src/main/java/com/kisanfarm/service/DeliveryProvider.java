package com.kisanfarm.service;

import java.math.BigDecimal;
import java.util.List;

/**
 * Delivery, courier serviceability, shipment creation, fulfillment lifecycle,
 * and tracking provider abstraction.
 * Implementations: {@link MockDeliveryProvider} (dev) and
 * {@link ShiprocketDeliveryProvider} (production).
 */
public interface DeliveryProvider {

    String name();

    ServiceabilityResult checkServiceability(ServiceabilityRequest request);

    ShipmentResult createShipment(CreateShipmentRequest request);

    TrackingResult trackShipment(String awbCode, Long shipmentId);

    /** Registers a seller/warehouse pickup address with the courier provider. */
    PickupLocationResult registerPickupLocation(PickupLocationRequest request);

    /** Schedules courier pickup for a dispatched shipment. */
    SchedulePickupResult schedulePickup(Long shipmentId);

    /** Generates a printable shipping label PDF URL for a shipment. */
    DocumentResult generateLabel(Long shipmentId);

    /** Generates a courier pickup manifest PDF URL for a shipment. */
    DocumentResult generateManifest(Long shipmentId);

    /** Generates an invoice PDF URL for a Shiprocket order. */
    DocumentResult generateInvoice(Long shiprocketOrderId);

    /** Cancels a shipment/order at the courier provider (best-effort before pickup). */
    CancelResult cancelShipment(Long shiprocketOrderId, String awbCode);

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
            BigDecimal lengthCm,
            BigDecimal breadthCm,
            BigDecimal heightCm,
            List<CreateShipmentItem> items
    ) {
        /** Convenience constructor defaulting dimensions to 10×10×10 cm. */
        public CreateShipmentRequest(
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
                List<CreateShipmentItem> items) {
            this(packageNumber, orderDate, pickupLocation, customerName,
                    addressLine1, addressLine2, city, state, pincode, email, phone,
                    cod, subTotal, weightKg,
                    new BigDecimal("10"), new BigDecimal("10"), new BigDecimal("10"),
                    items);
        }
    }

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

    record PickupLocationRequest(
            String pickupLocation,
            String name,
            String email,
            String phone,
            String address,
            String city,
            String state,
            String pincode
    ) {}

    record PickupLocationResult(
            boolean registered,
            String pickupLocation,
            String message
    ) {}

    record SchedulePickupResult(
            boolean scheduled,
            String pickupDate,
            String message
    ) {}

    record DocumentResult(
            boolean generated,
            String url,
            String message
    ) {}

    record CancelResult(
            boolean cancelled,
            String message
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
