package com.kisanfarm.controller;

import com.kisanfarm.service.AdminTokenGuard;
import com.kisanfarm.service.DeliveryProvider;
import com.kisanfarm.service.ShipmentService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * Admin fulfillment & shipment management endpoints.
 * All endpoints require {@code X-Admin-Token}.
 */
@RestController
@RequestMapping("/api/admin/shipments")
public class AdminShipmentController {

    private final ShipmentService shipmentService;
    private final AdminTokenGuard adminGuard;

    public AdminShipmentController(ShipmentService shipmentService, AdminTokenGuard adminGuard) {
        this.shipmentService = shipmentService;
        this.adminGuard = adminGuard;
    }

    @GetMapping
    public ResponseEntity<List<ShipmentService.ShipmentSummaryView>> listAll(
            @RequestHeader(value = "X-Admin-Token", required = false) String token) {
        adminGuard.require(token);
        return ResponseEntity.ok(shipmentService.listAllShipments());
    }

    @PostMapping("/{packageNumber}/retry-dispatch")
    public ResponseEntity<ShipmentService.ShipmentSummaryView> retryDispatch(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @PathVariable String packageNumber) {
        adminGuard.require(token);
        return ResponseEntity.ok(shipmentService.retryDispatchForPackage(packageNumber, null));
    }

    @PostMapping("/{packageNumber}/pickup")
    public ResponseEntity<ShipmentService.ShipmentSummaryView> schedulePickup(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @PathVariable String packageNumber) {
        adminGuard.require(token);
        return ResponseEntity.ok(shipmentService.schedulePickup(packageNumber, null));
    }

    @PostMapping("/{packageNumber}/label")
    public ResponseEntity<ShipmentService.ShipmentSummaryView> generateLabel(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @PathVariable String packageNumber) {
        adminGuard.require(token);
        return ResponseEntity.ok(shipmentService.generateLabel(packageNumber, null));
    }

    @PostMapping("/{packageNumber}/manifest")
    public ResponseEntity<ShipmentService.ShipmentSummaryView> generateManifest(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @PathVariable String packageNumber) {
        adminGuard.require(token);
        return ResponseEntity.ok(shipmentService.generateManifest(packageNumber, null));
    }

    @PostMapping("/{packageNumber}/invoice")
    public ResponseEntity<ShipmentService.ShipmentSummaryView> generateInvoice(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @PathVariable String packageNumber) {
        adminGuard.require(token);
        return ResponseEntity.ok(shipmentService.generateInvoice(packageNumber, null));
    }

    @PostMapping("/{packageNumber}/cancel")
    public ResponseEntity<ShipmentService.ShipmentSummaryView> cancelShipment(
            @RequestHeader(value = "X-Admin-Token", required = false) String token,
            @PathVariable String packageNumber,
            @RequestBody(required = false) Map<String, String> body) {
        adminGuard.require(token);
        String reason = body != null ? body.get("reason") : null;
        return ResponseEntity.ok(shipmentService.cancelShipment(packageNumber, reason, null));
    }

    @ExceptionHandler(AdminTokenGuard.ForbiddenException.class)
    public ResponseEntity<Map<String, String>> handleForbidden(AdminTokenGuard.ForbiddenException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> handleBadArg(IllegalArgumentException ex) {
        HttpStatus status = ex.getMessage() != null && ex.getMessage().toLowerCase().contains("not found")
                ? HttpStatus.NOT_FOUND : HttpStatus.BAD_REQUEST;
        return ResponseEntity.status(status).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(DeliveryProvider.DeliveryServiceException.class)
    public ResponseEntity<Map<String, String>> handleDelivery(DeliveryProvider.DeliveryServiceException ex) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("message", ex.getMessage()));
    }
}
