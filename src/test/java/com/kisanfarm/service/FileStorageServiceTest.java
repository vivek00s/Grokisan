package com.kisanfarm.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class FileStorageServiceTest {

    private static final byte[] PNG = Base64.getDecoder().decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=");

    @TempDir
    Path tempDir;

    @Test
    void storeProductImageStoresValidatedImageAndReturnsPublicUrl() {
        FileStorageService service = service();
        MockMultipartFile file = new MockMultipartFile(
                "image", "rice.png", "image/png", PNG);

        String url = service.storeProductImage(file);

        assertThat(url).startsWith("/uploads/product-images/");
        assertThat(Files.exists(tempDir.resolve(url.substring("/uploads/".length())))).isTrue();
    }

    @Test
    void storeProductImageRejectsNonImageContentEvenWithImageExtension() {
        FileStorageService service = service();
        MockMultipartFile file = new MockMultipartFile(
                "image", "not-an-image.png", "image/png", "not a png".getBytes());

        assertThatThrownBy(() -> service.storeProductImage(file))
                .isInstanceOf(FileStorageService.UploadException.class)
                .hasMessageContaining("invalid");
    }

    @Test
    void storeProductImageRejectsUnsupportedExtension() {
        FileStorageService service = service();
        MockMultipartFile file = new MockMultipartFile(
                "image", "document.pdf", "application/pdf", PNG);

        assertThatThrownBy(() -> service.storeProductImage(file))
                .isInstanceOf(FileStorageService.UploadException.class)
                .hasMessageContaining("JPG, PNG or WebP");
    }

    private FileStorageService service() {
        FileStorageService service = new FileStorageService();
        ReflectionTestUtils.setField(service, "uploadDir", tempDir.toString());
        return service;
    }
}
