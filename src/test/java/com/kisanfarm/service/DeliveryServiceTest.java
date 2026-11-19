package com.kisanfarm.service;

import com.kisanfarm.dao.ProductDao;
import com.kisanfarm.dao.SellerDao;
import com.kisanfarm.model.Product;
import com.kisanfarm.model.Seller;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DeliveryServiceTest {

    @Mock
    private DeliveryProvider deliveryProvider;

    @Mock
    private ProductDao productDao;

    @Mock
    private SellerDao sellerDao;

    private DeliveryService service(BigDecimal deliveryCharge, BigDecimal freeThreshold) {
        return new DeliveryService(
                deliveryProvider,
                productDao,
                sellerDao,
                "411001",
                new BigDecimal("0.5"),
                deliveryCharge,
                freeThreshold
        );
    }

    @Test
    void checkServiceability_rejectsInvalidPincodeBeforeCallingProvider() {
        DeliveryService svc = service(new BigDecimal("49.00"), new BigDecimal("499.00"));

        assertThatThrownBy(() -> svc.checkServiceability("012345", null, null, null, true))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("6-digit");

        assertThatThrownBy(() -> svc.checkServiceability("4110", null, null, null, true))
                .isInstanceOf(IllegalArgumentException.class);

        verifyNoInteractions(deliveryProvider);
    }

    @Test
    void checkServiceability_usesSellerAddressPincodeWhenPresent() {
        Product product = new Product();
        product.setId(5L);
        product.setSellerId(10L);
        product.setPrice(new BigDecimal("300.00"));

        Seller seller = new Seller();
        seller.setId(10L);
        seller.setBusinessAddress("Market Yard, Rajkot, Gujarat - 360001");

        when(productDao.findById(5L)).thenReturn(Optional.of(product));
        when(sellerDao.findById(10L)).thenReturn(Optional.of(seller));
        when(deliveryProvider.name()).thenReturn("shiprocket");
        when(deliveryProvider.checkServiceability(any())).thenReturn(
                new DeliveryProvider.ServiceabilityResult(
                        true, "411038", "Pune", "Delhivery", 3, "13 Nov 2026",
                        new BigDecimal("55.00"), true, "Estimated delivery by 13 Nov 2026"
                )
        );

        DeliveryService svc = service(new BigDecimal("49.00"), new BigDecimal("499.00"));
        DeliveryService.DeliveryCheckResponse resp = svc.checkServiceability(" 411 038 ", 5L, null, null, true);

        ArgumentCaptor<DeliveryProvider.ServiceabilityRequest> captor =
                ArgumentCaptor.forClass(DeliveryProvider.ServiceabilityRequest.class);
        verify(deliveryProvider).checkServiceability(captor.capture());

        assertThat(captor.getValue().pickupPincode()).isEqualTo("360001");
        assertThat(captor.getValue().deliveryPincode()).isEqualTo("411038");
        assertThat(resp.serviceable()).isTrue();
        assertThat(resp.freeDelivery()).isFalse();
        assertThat(resp.shippingCharge()).isEqualByComparingTo("55.00");
    }

    @Test
    void checkServiceability_appliesFreeDeliveryAboveThreshold() {
        when(deliveryProvider.name()).thenReturn("mock");
        when(deliveryProvider.checkServiceability(any())).thenReturn(
                new DeliveryProvider.ServiceabilityResult(
                        true, "560001", "Bengaluru", "GrowKisan Express (Mock)", 3, "13 Nov 2026",
                        new BigDecimal("49.00"), true, "Estimated delivery by 13 Nov 2026"
                )
        );

        DeliveryService svc = service(new BigDecimal("49.00"), new BigDecimal("499.00"));
        DeliveryService.DeliveryCheckResponse resp = svc.checkServiceability(
                "560001", null, new BigDecimal("600.00"), null, true);

        assertThat(resp.serviceable()).isTrue();
        assertThat(resp.freeDelivery()).isTrue();
        assertThat(resp.shippingCharge()).isEqualByComparingTo("0.00");
    }

    @Test
    void checkCartServiceability_handlesMixedSellerAvailability() {
        Product p1 = new Product();
        p1.setId(1L);
        p1.setName("Oil Seed");
        p1.setSellerId(10L);
        p1.setPrice(new BigDecimal("100.00"));

        Product p2 = new Product();
        p2.setId(2L);
        p2.setName("Vivek Tractor Tool");
        p2.setSellerId(20L);
        p2.setPrice(new BigDecimal("200.00"));

        Seller s1 = new Seller();
        s1.setId(10L);
        s1.setBusinessAddress("Pune, 411001");

        Seller s2 = new Seller();
        s2.setId(20L);
        s2.setBusinessAddress("Remote Depot, 999999");

        when(productDao.findById(1L)).thenReturn(Optional.of(p1));
        when(productDao.findById(2L)).thenReturn(Optional.of(p2));
        when(sellerDao.findById(10L)).thenReturn(Optional.of(s1));
        when(sellerDao.findById(20L)).thenReturn(Optional.of(s2));
        when(deliveryProvider.name()).thenReturn("shiprocket");

        when(deliveryProvider.checkServiceability(any())).thenAnswer(inv -> {
            DeliveryProvider.ServiceabilityRequest req = inv.getArgument(0);
            if ("411001".equals(req.pickupPincode())) {
                return new DeliveryProvider.ServiceabilityResult(
                        true, "560048", "Bengaluru", "Delhivery", 3, "13 Nov 2026",
                        new BigDecimal("49.00"), true, "Estimated delivery by 13 Nov 2026");
            }
            return new DeliveryProvider.ServiceabilityResult(
                    false, "560048", null, null, null, null,
                    null, false, "Not deliverable from warehouse 999999");
        });

        DeliveryService svc = service(new BigDecimal("49.00"), new BigDecimal("499.00"));
        DeliveryService.CartDeliveryCheckResponse resp = svc.checkCartServiceability(
                "560048",
                List.of(
                        new DeliveryService.CartDeliveryItemRequest(1L, 1),
                        new DeliveryService.CartDeliveryItemRequest(2L, 1)
                ),
                new BigDecimal("300.00"),
                true
        );

        assertThat(resp.allServiceable()).isFalse();
        assertThat(resp.serviceableCount()).isEqualTo(1);
        assertThat(resp.unserviceableCount()).isEqualTo(1);
        assertThat(resp.items()).hasSize(2);
        assertThat(resp.items().get(0).serviceable()).isTrue();
        assertThat(resp.items().get(1).serviceable()).isFalse();
        assertThat(resp.items().get(1).productName()).isEqualTo("Vivek Tractor Tool");
    }

    @Test
    void checkCartServiceability_batchesItemsFromSamePickupWarehouse() {
        Product p1 = new Product();
        p1.setId(1L);
        p1.setName("Seeds");
        p1.setPrice(new BigDecimal("200.00"));

        Product p2 = new Product();
        p2.setId(2L);
        p2.setName("Fertilizer");
        p2.setPrice(new BigDecimal("150.00"));

        when(productDao.findById(1L)).thenReturn(Optional.of(p1));
        when(productDao.findById(2L)).thenReturn(Optional.of(p2));
        when(deliveryProvider.name()).thenReturn("mock");
        when(deliveryProvider.checkServiceability(any())).thenReturn(
                new DeliveryProvider.ServiceabilityResult(
                        true, "560048", "Bengaluru", "GrowKisan Express", 2, "12 Nov 2026",
                        new BigDecimal("39.00"), true, "Estimated delivery by 12 Nov 2026"));

        DeliveryService svc = service(new BigDecimal("49.00"), new BigDecimal("499.00"));
        DeliveryService.CartDeliveryCheckResponse resp = svc.checkCartServiceability(
                "560048",
                List.of(
                        new DeliveryService.CartDeliveryItemRequest(1L, 2),
                        new DeliveryService.CartDeliveryItemRequest(2L, 1)
                ),
                new BigDecimal("550.00"),
                true
        );

        // Both products share default admin warehouse 411001 -> only 1 provider call
        verify(deliveryProvider, times(1)).checkServiceability(any());
        assertThat(resp.allServiceable()).isTrue();
        assertThat(resp.freeDelivery()).isTrue();
        assertThat(resp.totalShippingCharge()).isEqualByComparingTo("0.00");
    }
}
