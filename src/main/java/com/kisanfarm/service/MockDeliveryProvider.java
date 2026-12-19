package com.kisanfarm.service;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;

/**
 * Development delivery provider. Simulates pincode serviceability, weight-based
 * pricing, shipment creation, fulfillment actions (pickup, label, manifest,
 * invoice, cancel), and tracking locally without requiring live Shiprocket
 * credentials. Pincode {@code 999999} simulates an unserviceable route.
 */
@Component
@ConditionalOnProperty(name = "kisanfarm.delivery.provider", havingValue = "mock", matchIfMissing = true)
public class MockDeliveryProvider implements DeliveryProvider {

    private static final DateTimeFormatter DATE_FMT =
            DateTimeFormatter.ofPattern("dd MMM yyyy", Locale.ENGLISH);
    private static final DateTimeFormatter TS_FMT =
            DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm a", Locale.ENGLISH);

    @Override
    public String name() {
        return "mock";
    }

    @Override
    public ServiceabilityResult checkServiceability(ServiceabilityRequest request) {
        String deliveryPin = request.deliveryPincode();
        String pickupPin = request.pickupPincode();
        if ("999999".equals(deliveryPin) || "999999".equals(pickupPin)) {
            return new ServiceabilityResult(
                    false,
                    deliveryPin,
                    null,
                    null,
                    null,
                    null,
                    null,
                    false,
                    "Delivery is currently not available for pincode " + deliveryPin
                            + ("999999".equals(pickupPin) ? " from seller warehouse (" + pickupPin + ")." : ".")
            );
        }

        int days = estimateDays(pickupPin, deliveryPin);
        String eta = LocalDate.now().plusDays(days).format(DATE_FMT);
        BigDecimal baseRate = days <= 2 ? new BigDecimal("39.00")
                : days <= 4 ? new BigDecimal("49.00")
                : new BigDecimal("59.00");

        // Weight-aware mock rate: base covers first 0.5 kg, +₹20 per extra 0.5 kg slab.
        BigDecimal weight = request.weightKg() != null && request.weightKg().signum() > 0
                ? request.weightKg() : new BigDecimal("0.5");
        int extraSlabs = Math.max(0, weight.subtract(new BigDecimal("0.5"))
                .divide(new BigDecimal("0.5"), 0, RoundingMode.CEILING).intValue());
        BigDecimal rate = baseRate.add(BigDecimal.valueOf(extraSlabs * 20L)).setScale(2, RoundingMode.HALF_UP);

        return new ServiceabilityResult(
                true,
                deliveryPin,
                null,
                "GrowKisan Express (Mock)",
                days,
                eta,
                rate,
                true,
                "Estimated delivery by " + eta
        );
    }

    @Override
    public ShipmentResult createShipment(CreateShipmentRequest request) {
        long seed = Math.abs((long) request.packageNumber().hashCode());
        long mockSrOrderId = 800000L + (seed % 100000L);
        long mockShipmentId = 900000L + (seed % 100000L);
        String awb = "MOCK" + request.packageNumber().replaceAll("[^A-Za-z0-9]", "");
        String eta = LocalDate.now().plusDays(3).format(DATE_FMT);

        return new ShipmentResult(
                true,
                mockSrOrderId,
                mockShipmentId,
                awb,
                "GrowKisan Express (Mock)",
                "READY_TO_SHIP",
                null,
                eta,
                null
        );
    }

    @Override
    public TrackingResult trackShipment(String awbCode, Long shipmentId) {
        String now = LocalDateTime.now().format(TS_FMT);
        String eta = LocalDate.now().plusDays(3).format(DATE_FMT);
        List<TrackingActivity> activities = List.of(
                new TrackingActivity(
                        now,
                        "READY_TO_SHIP",
                        "Courier assigned (Mock) — awaiting pickup",
                        "Origin Warehouse"
                )
        );
        return new TrackingResult(
                true,
                "READY_TO_SHIP",
                "GrowKisan Express (Mock)",
                awbCode,
                eta,
                null,
                activities
        );
    }

    @Override
    public PickupLocationResult registerPickupLocation(PickupLocationRequest request) {
        return new PickupLocationResult(
                true,
                request.pickupLocation(),
                "Pickup location registered in mock mode."
        );
    }

    @Override
    public SchedulePickupResult schedulePickup(Long shipmentId) {
        String pickupDate = LocalDate.now().plusDays(1).format(DATE_FMT);
        return new SchedulePickupResult(
                true,
                pickupDate,
                "Pickup scheduled (mock) for " + pickupDate
        );
    }

    @Override
    public DocumentResult generateLabel(Long shipmentId) {
        return new DocumentResult(
                true,
                "https://mock-ship.local/labels/" + shipmentId + ".pdf",
                "Shipping label generated (mock)."
        );
    }

    @Override
    public DocumentResult generateManifest(Long shipmentId) {
        return new DocumentResult(
                true,
                "https://mock-ship.local/manifests/" + shipmentId + ".pdf",
                "Manifest generated (mock)."
        );
    }

    @Override
    public DocumentResult generateInvoice(Long shiprocketOrderId) {
        return new DocumentResult(
                true,
                "https://mock-ship.local/invoices/" + shiprocketOrderId + ".pdf",
                "Invoice generated (mock)."
        );
    }

    @Override
    public CancelResult cancelShipment(Long shiprocketOrderId, String awbCode) {
        return new CancelResult(true, "Shipment cancelled (mock).");
    }

    private static int estimateDays(String pickupPin, String deliveryPin) {
        if (pickupPin == null || pickupPin.isEmpty() || deliveryPin == null || deliveryPin.isEmpty()) {
            return 3;
        }
        int zoneDiff = Math.abs(pickupPin.charAt(0) - deliveryPin.charAt(0));
        if (zoneDiff == 0) return 2;
        if (zoneDiff <= 2) return 3;
        if (zoneDiff <= 4) return 4;
        return 5;
    }
}
