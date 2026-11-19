package com.kisanfarm.service;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;

/**
 * Development delivery provider. Simulates pincode serviceability, shipment
 * creation, and live tracking locally without requiring live Shiprocket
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
        BigDecimal rate = days <= 2 ? new BigDecimal("39.00")
                : days <= 4 ? new BigDecimal("49.00")
                : new BigDecimal("59.00");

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
                        "Courier assigned & manifest generated — awaiting pickup",
                        "Origin Warehouse"
                ),
                new TrackingActivity(
                        now,
                        "CONFIRMED",
                        "Order verified and packed by seller",
                        "GrowKisan Hub"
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
