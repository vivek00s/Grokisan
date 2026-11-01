package com.kisanfarm.service;

import com.kisanfarm.dao.OrderDao;
import com.kisanfarm.dao.PaymentDao;
import com.kisanfarm.dao.ProductDao;
import com.kisanfarm.model.Product;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class OrderServiceTest {

    @Mock
    private ProductDao productDao;

    @Mock
    private OrderDao orderDao;

    @Mock
    private PaymentDao paymentDao;

    @Mock
    private PaymentProvider paymentProvider;

    @Test
    void razorpayCheckoutRejectsAmountsBelowMinimumBeforeSavingOrder() {
        Product product = new Product();
        product.setId(1L);
        product.setName("Oil seed");
        product.setApprovalStatus("APPROVED");
        product.setStockQuantity(10);
        product.setPrice(new BigDecimal("1.00"));
        product.setDiscountPercent(new BigDecimal("10.00"));
        when(productDao.findById(1L)).thenReturn(Optional.of(product));
        when(paymentProvider.name()).thenReturn("razorpay");

        OrderService orderService = new OrderService(productDao, orderDao, paymentDao, paymentProvider);
        ReflectionTestUtils.setField(orderService, "deliveryCharge", BigDecimal.ZERO);
        ReflectionTestUtils.setField(orderService, "freeDeliveryThreshold", BigDecimal.ZERO);

        assertThatThrownBy(() -> orderService.checkout(
                List.of(new OrderService.CartLine(1L, 1)),
                new OrderService.Address("Buyer", "9876543210", "Address", null,
                        "City", "State", "123456")))
                .isInstanceOf(OrderService.CheckoutException.class)
                .hasMessageContaining("minimum order total of ₹1.00");

        verify(orderDao, never()).save(any());
        verify(paymentDao, never()).save(any());
    }
}
