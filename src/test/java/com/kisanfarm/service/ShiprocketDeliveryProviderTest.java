package com.kisanfarm.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/**
 * Unit tests for {@link ShiprocketDeliveryProvider} using mocked Shiprocket
 * HTTP responses. No network calls leave the test JVM.
 */
class ShiprocketDeliveryProviderTest {

    private static final String BASE_URL = "https://apiv2.shiprocket.in/v1/external";

    private MockRestServiceServer server;
    private ShiprocketDeliveryProvider provider;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        provider = new ShiprocketDeliveryProvider("api@kisanfarm.test", "secret", BASE_URL, 30, 0, builder);
    }

    @Test
    void checkServiceability_cachesTokenAndServiceabilityResponse() {
        server.expect(requestTo(BASE_URL + "/auth/login"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"token\":\"jwt-token-1\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/courier/serviceability/?pickup_postcode=411001&delivery_postcode=560001&weight=0.5&cod=1"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header("Authorization", "Bearer jwt-token-1"))
                .andRespond(withSuccess("""
                        {
                          "status": 200,
                          "data": {
                            "recommended_courier_company_id": 43,
                            "available_courier_companies": [
                              {
                                "courier_company_id": 10,
                                "courier_name": "Blocked Courier",
                                "blocked": 1,
                                "rate": 20,
                                "estimated_delivery_days": "2",
                                "etd": "Nov 12, 2026",
                                "cod": 1,
                                "city": "Bengaluru"
                              },
                              {
                                "courier_company_id": 43,
                                "courier_name": "Delhivery Surface",
                                "blocked": 0,
                                "rate": 54,
                                "estimated_delivery_days": "4",
                                "etd": "Nov 14, 2026",
                                "cod": 1,
                                "city": "Bengaluru"
                              }
                            ]
                          }
                        }
                        """, MediaType.APPLICATION_JSON));

        DeliveryProvider.ServiceabilityRequest req = new DeliveryProvider.ServiceabilityRequest(
                "411001", "560001", new BigDecimal("0.5"), true);

        DeliveryProvider.ServiceabilityResult first = provider.checkServiceability(req);
        DeliveryProvider.ServiceabilityResult second = provider.checkServiceability(req);

        assertThat(first.serviceable()).isTrue();
        assertThat(first.courierName()).isEqualTo("Delhivery Surface");
        assertThat(first.estimatedDays()).isEqualTo(4);
        assertThat(first.estimatedDeliveryDate()).isEqualTo("Nov 14, 2026");
        assertThat(first.shippingRate()).isEqualByComparingTo("54.00");
        assertThat(first.codAvailable()).isTrue();
        assertThat(first.city()).isEqualTo("Bengaluru");
        assertThat(second).isEqualTo(first);

        server.verify();
    }

    @Test
    void checkServiceability_refreshesTokenOnceOn401() {
        server.expect(requestTo(BASE_URL + "/auth/login"))
                .andRespond(withSuccess("{\"token\":\"expired-token\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/courier/serviceability/?pickup_postcode=411001&delivery_postcode=110001&weight=1&cod=0"))
                .andExpect(header("Authorization", "Bearer expired-token"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));

        server.expect(requestTo(BASE_URL + "/auth/login"))
                .andRespond(withSuccess("{\"token\":\"fresh-token\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/courier/serviceability/?pickup_postcode=411001&delivery_postcode=110001&weight=1&cod=0"))
                .andExpect(header("Authorization", "Bearer fresh-token"))
                .andRespond(withSuccess("""
                        {
                          "status": 200,
                          "data": {
                            "available_courier_companies": [
                              {
                                "courier_company_id": 12,
                                "courier_name": "Blue Dart",
                                "blocked": 0,
                                "rate": 68,
                                "estimated_delivery_days": "2",
                                "etd": "Nov 12, 2026",
                                "cod": 0,
                                "city": "New Delhi"
                              }
                            ]
                          }
                        }
                        """, MediaType.APPLICATION_JSON));

        DeliveryProvider.ServiceabilityResult result = provider.checkServiceability(
                new DeliveryProvider.ServiceabilityRequest("411001", "110001", new BigDecimal("1.0"), false));

        assertThat(result.serviceable()).isTrue();
        assertThat(result.courierName()).isEqualTo("Blue Dart");
        assertThat(result.codAvailable()).isFalse();
        server.verify();
    }

    @Test
    void checkServiceability_emptyCouriers_returnsUnserviceable() {
        server.expect(requestTo(BASE_URL + "/auth/login"))
                .andRespond(withSuccess("{\"token\":\"t1\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/courier/serviceability/?pickup_postcode=411001&delivery_postcode=999999&weight=0.5&cod=1"))
                .andRespond(withSuccess("{\"status\":200,\"data\":{\"available_courier_companies\":[]}}", MediaType.APPLICATION_JSON));

        DeliveryProvider.ServiceabilityResult result = provider.checkServiceability(
                new DeliveryProvider.ServiceabilityRequest("411001", "999999", new BigDecimal("0.5"), true));

        assertThat(result.serviceable()).isFalse();
        assertThat(result.message()).contains("not available");
        server.verify();
    }

    @Test
    void createShipment_createsOrderAndAssignsAwb() {
        server.expect(requestTo(BASE_URL + "/auth/login"))
                .andRespond(withSuccess("{\"token\":\"t1\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/orders/create/adhoc"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer t1"))
                .andRespond(withSuccess("{\"order_id\":12345,\"shipment_id\":67890,\"status\":\"NEW\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/courier/assign/awb"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer t1"))
                .andRespond(withSuccess("""
                        {
                          "awb_assign_status": 1,
                          "response": {
                            "data": {
                              "shipment_id": 67890,
                              "awb_code": "31012345678",
                              "courier_name": "Delhivery Surface",
                              "etd": "2026-11-15"
                            }
                          }
                        }
                        """, MediaType.APPLICATION_JSON));

        DeliveryProvider.ShipmentResult res = provider.createShipment(
                new DeliveryProvider.CreateShipmentRequest(
                        "GK10001", "2026-11-11 00:15:00", "Primary",
                        "Ramesh Patel", "Plot 12", "", "Pune", "Maharashtra", "411038",
                        "ramesh@test.in", "9876543210", false, new BigDecimal("500.00"),
                        new BigDecimal("0.5"),
                        List.of(new DeliveryProvider.CreateShipmentItem("Seeds", "SEED-1", 1, new BigDecimal("500.00")))
                )
        );

        assertThat(res.dispatched()).isTrue();
        assertThat(res.shiprocketOrderId()).isEqualTo(12345L);
        assertThat(res.shipmentId()).isEqualTo(67890L);
        assertThat(res.awbCode()).isEqualTo("31012345678");
        assertThat(res.courierName()).isEqualTo("Delhivery Surface");
        assertThat(res.status()).isEqualTo("READY_TO_SHIP");
        assertThat(res.trackingUrl()).contains("31012345678");
        server.verify();
    }

    @Test
    void createShipment_awbErrorPreservesCreatedShipmentIds() {
        server.expect(requestTo(BASE_URL + "/auth/login"))
                .andRespond(withSuccess("{\"token\":\"t1\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/orders/create/adhoc"))
                .andRespond(withSuccess("{\"order_id\":12345,\"shipment_id\":67890,\"status\":\"NEW\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/courier/assign/awb"))
                .andRespond(withServerError());

        DeliveryProvider.ShipmentResult res = provider.createShipment(
                new DeliveryProvider.CreateShipmentRequest(
                        "GK10002", "2026-11-11 00:15:00", "Primary",
                        "Buyer", "Line 1", "", "Pune", "MH", "411038",
                        null, "9876543210", false, new BigDecimal("100.00"),
                        new BigDecimal("0.5"),
                        List.of(new DeliveryProvider.CreateShipmentItem("Seeds", "SEED-1", 1, new BigDecimal("100.00")))
                )
        );

        assertThat(res.dispatched()).isTrue();
        assertThat(res.shiprocketOrderId()).isEqualTo(12345L);
        assertThat(res.shipmentId()).isEqualTo(67890L);
        assertThat(res.awbCode()).isNull();
        assertThat(res.status()).isEqualTo("CONFIRMED");
        assertThat(res.errorMessage()).isNotBlank();
        server.verify();
    }

    @Test
    void trackShipment_parsesActivitiesAndNormalizesStatus() {
        server.expect(requestTo(BASE_URL + "/auth/login"))
                .andRespond(withSuccess("{\"token\":\"t1\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/courier/track/awb/31012345678"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header("Authorization", "Bearer t1"))
                .andRespond(withSuccess("""
                        {
                          "tracking_data": {
                            "track_status": 1,
                            "track_url": "https://shiprocket.co/tracking/31012345678",
                            "shipment_track": [
                              {
                                "awb_code": "31012345678",
                                "courier_name": "Delhivery Surface",
                                "current_status": "Out for Delivery",
                                "edd": "2026-11-14"
                              }
                            ],
                            "shipment_track_activities": [
                              {
                                "date": "2026-11-14 08:30:00",
                                "activity": "Out for delivery",
                                "location": "Pune Hub",
                                "sr-status-label": "OUT FOR DELIVERY"
                              },
                              {
                                "date": "2026-11-12 16:00:00",
                                "activity": "Shipment Picked Up",
                                "location": "Mumbai Warehouse",
                                "sr-status-label": "PICKED UP"
                              }
                            ]
                          }
                        }
                        """, MediaType.APPLICATION_JSON));

        DeliveryProvider.TrackingResult track = provider.trackShipment("31012345678", 67890L);

        assertThat(track.found()).isTrue();
        assertThat(track.currentStatus()).isEqualTo("OUT_FOR_DELIVERY");
        assertThat(track.courierName()).isEqualTo("Delhivery Surface");
        assertThat(track.estimatedDeliveryDate()).isEqualTo("2026-11-14");
        assertThat(track.activities()).hasSize(2);
        assertThat(track.activities().get(0).location()).isEqualTo("Pune Hub");
        assertThat(track.activities().get(1).status()).isEqualTo("PICKED_UP");
        server.verify();
    }

    @Test
    void fulfillmentApis_registerPickupSchedulePickupLabelManifestInvoiceCancel() {
        server.expect(requestTo(BASE_URL + "/auth/login"))
                .andRespond(withSuccess("{\"token\":\"t1\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/settings/company/addpickup"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"success\":true,\"pickup_id\":99}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/courier/generate/pickup"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"pickup_status\":1,\"response\":{\"pickup_scheduled_date\":\"2026-12-20\"}}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/courier/generate/label"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"label_url\":\"https://cdn.shiprocket.in/label/123.pdf\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/manifests/generate"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"manifest_url\":\"https://cdn.shiprocket.in/manifest/123.pdf\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/orders/print/invoice"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"invoice_url\":\"https://cdn.shiprocket.in/invoice/123.pdf\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/orders/cancel/shipment/awbs"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"message\":\"AWB cancelled\"}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/orders/cancel"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"status\":200,\"message\":\"Order cancelled\"}", MediaType.APPLICATION_JSON));

        var pickupReg = provider.registerPickupLocation(new DeliveryProvider.PickupLocationRequest(
                "seller_7", "Kisan Agro", "s7@test.in", "9876543210", "Main Road", "Pune", "Maharashtra", "411001"));
        assertThat(pickupReg.registered()).isTrue();

        var sched = provider.schedulePickup(67890L);
        assertThat(sched.scheduled()).isTrue();
        assertThat(sched.pickupDate()).isEqualTo("2026-12-20");

        var label = provider.generateLabel(67890L);
        assertThat(label.generated()).isTrue();
        assertThat(label.url()).contains("label/123.pdf");

        var manifest = provider.generateManifest(67890L);
        assertThat(manifest.generated()).isTrue();
        assertThat(manifest.url()).contains("manifest/123.pdf");

        var invoice = provider.generateInvoice(12345L);
        assertThat(invoice.generated()).isTrue();
        assertThat(invoice.url()).contains("invoice/123.pdf");

        var cancel = provider.cancelShipment(12345L, "AWB123");
        assertThat(cancel.cancelled()).isTrue();

        server.verify();
    }
}
