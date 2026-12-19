package com.kisanfarm.service;

import com.kisanfarm.dao.ProductDao;
import com.kisanfarm.dao.SellerDao;
import com.kisanfarm.model.Product;
import com.kisanfarm.model.Seller;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SellerServiceProductApprovalTest {

    @Mock private SellerDao sellerDao;
    @Mock private ProductDao productDao;
    @InjectMocks private SellerService sellerService;

    private void stubActiveSeller() {
        Seller seller = new Seller();
        seller.setId(7L);
        seller.setStatus("ACTIVE");
        when(sellerDao.findById(7L)).thenReturn(Optional.of(seller));
    }

    private void setShippingDims(Product p) {
        p.setWeightKg(new BigDecimal("1.5"));
        p.setLengthCm(new BigDecimal("20"));
        p.setBreadthCm(new BigDecimal("15"));
        p.setHeightCm(new BigDecimal("10"));
    }

    @Test
    void addProductStartsPendingAndUsesAuthenticatedSellerId() {
        stubActiveSeller();
        when(productDao.save(any(Product.class))).thenReturn(42L);
        Product product = new Product();
        product.setName("Rice");
        product.setPrice(new BigDecimal("25.00"));
        setShippingDims(product);

        Product saved = sellerService.addProduct(7L, product);

        assertThat(saved.getId()).isEqualTo(42L);
        assertThat(saved.getSellerId()).isEqualTo(7L);
        assertThat(saved.getApprovalStatus()).isEqualTo("PENDING");
        verify(productDao).save(product);
    }

    @Test
    void addProductRequiresWeightAndDimensionsForShipping() {
        stubActiveSeller();
        Product product = new Product();
        product.setName("Rice");
        product.setPrice(new BigDecimal("25.00"));

        assertThatThrownBy(() -> sellerService.addProduct(7L, product))
                .isInstanceOf(SellerService.SellerException.class)
                .hasMessageContaining("weight");
    }

    @Test
    void sellerEditOfApprovedProductReturnsItToPendingReview() {
        stubActiveSeller();
        Product existing = new Product();
        existing.setId(42L);
        existing.setSellerId(7L);
        existing.setApprovalStatus("APPROVED");
        existing.setImageUrl("/uploads/product-images/old.jpg");
        existing.setImages("[\"/uploads/product-images/old.jpg\"]");
        when(productDao.findById(42L)).thenReturn(Optional.of(existing));

        Product update = new Product();
        update.setName("Updated Rice");
        update.setPrice(new BigDecimal("30.00"));
        update.setImageUrl("/uploads/product-images/cover.jpg");
        update.setImages("[\"/uploads/product-images/cover.jpg\",\"/uploads/product-images/side.jpg\"]");
        setShippingDims(update);

        Product saved = sellerService.updateProduct(7L, 42L, update);

        assertThat(saved.getName()).isEqualTo("Updated Rice");
        assertThat(saved.getApprovalStatus()).isEqualTo("PENDING");
        assertThat(saved.getSellerId()).isEqualTo(7L);
        assertThat(saved.getWeightKg()).isEqualByComparingTo("1.5");
        assertThat(saved.getImageUrl()).isEqualTo("/uploads/product-images/cover.jpg");
        assertThat(saved.getImageList()).containsExactly(
                "/uploads/product-images/cover.jpg", "/uploads/product-images/side.jpg");
        verify(productDao).update(existing);
    }

    @Test
    void adminReviewChangesOnlyPendingSellerProducts() {
        Product pending = new Product();
        pending.setId(42L);
        pending.setSellerId(7L);
        pending.setApprovalStatus("PENDING");
        pending.setImageUrl("/uploads/product-images/rice.png");
        when(productDao.findById(42L)).thenReturn(Optional.of(pending));
        when(productDao.updateApprovalDetails(42L, "APPROVED", null, "admin")).thenReturn(1);

        Product reviewed = sellerService.setProductApproval(42L, "APPROVED");

        assertThat(reviewed.getApprovalStatus()).isEqualTo("APPROVED");
        verify(productDao).updateApprovalDetails(42L, "APPROVED", null, "admin");
    }

    @Test
    void adminRejectionPersistsTheExactReasonForSeller() {
        Product pending = new Product();
        pending.setId(43L);
        pending.setSellerId(7L);
        pending.setApprovalStatus("PENDING");
        pending.setImageUrl("/uploads/product-images/rice.png");
        when(productDao.findById(43L)).thenReturn(Optional.of(pending));
        when(productDao.updateApprovalDetails(43L, "REJECTED", "Image not perfect", "admin")).thenReturn(1);

        Product rejected = sellerService.setProductApproval(43L, "REJECTED", " Image not perfect ", "admin");

        assertThat(rejected.getApprovalStatus()).isEqualTo("REJECTED");
        assertThat(rejected.getRejectionReason()).isEqualTo("Image not perfect");
        verify(productDao).updateApprovalDetails(43L, "REJECTED", "Image not perfect", "admin");
    }

    @Test
    void adminRejectionFailsIfReasonCannotBePersisted() {
        Product pending = new Product();
        pending.setId(44L);
        pending.setSellerId(7L);
        pending.setApprovalStatus("PENDING");
        pending.setImageUrl("/uploads/product-images/rice.png");
        when(productDao.findById(44L)).thenReturn(Optional.of(pending));
        when(productDao.updateApprovalDetails(44L, "REJECTED", "Image not perfect", "admin")).thenReturn(0);

        assertThatThrownBy(() ->
                        sellerService.setProductApproval(44L, "REJECTED", "Image not perfect", "admin"))
                .isInstanceOf(SellerService.SellerException.class)
                .hasMessageContaining("Could not save the product review");
    }
}
