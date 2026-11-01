package com.kisanfarm.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Set;
import java.util.UUID;

/**
 * Stores uploaded seller documents on disk under an upload directory and returns
 * a public-relative path (served via /uploads/**). Validates type and size
 * server-side. The file CONTENTS are never logged.
 */
@Service
public class FileStorageService {

    private static final Logger log = LoggerFactory.getLogger(FileStorageService.class);

    private static final Set<String> ALLOWED = Set.of(
            "pdf", "jpg", "jpeg", "png", "webp", "xlsx", "xls", "doc", "docx"
    );
    private static final long MAX_BYTES = 10L * 1024 * 1024; // 10 MB for brochures/catalogues/price-lists
    private static final Set<String> PRODUCT_IMAGE_EXTENSIONS = Set.of("jpg", "jpeg", "png", "webp");
    private static final int IMAGE_SIGNATURE_BYTES = 12;

    @Value("${kisanfarm.upload.dir:uploads}")
    private String uploadDir;

    public static class UploadException extends RuntimeException {
        public UploadException(String message) { super(message); }
    }

    /**
     * Save a document into a sub-folder (e.g. "seller-docs") and return a
     * web path like "/uploads/seller-docs/<uuid>.pdf".
     */
    public String store(MultipartFile file, String subfolder) {
        if (file == null || file.isEmpty()) throw new UploadException("No file provided.");
        if (file.getSize() > MAX_BYTES) throw new UploadException("File size should not exceed 10 MB.");

        String ext = extensionOf(file.getOriginalFilename());
        if (ext == null || !ALLOWED.contains(ext.toLowerCase())) {
            throw new UploadException("Only PDF, JPG, PNG, Excel and Word files are allowed.");
        }

        return storeValidated(file, subfolder, ext);
    }

    /** Stores a raster product image after checking its extension and file signature. */
    public String storeProductImage(MultipartFile file) {
        if (file == null || file.isEmpty()) throw new UploadException("Choose a product image to upload.");
        if (file.getSize() > MAX_BYTES) throw new UploadException("Product image size cannot exceed 10 MB.");

        String ext = extensionOf(file.getOriginalFilename());
        if (ext == null || !PRODUCT_IMAGE_EXTENSIONS.contains(ext.toLowerCase())) {
            throw new UploadException("Product images must be JPG, PNG or WebP.");
        }

        String contentType = file.getContentType();
        if (contentType != null && !contentType.isBlank()
                && !contentType.equalsIgnoreCase("application/octet-stream")
                && !contentType.toLowerCase().startsWith("image/")) {
            throw new UploadException("The selected file is not an image.");
        }
        try (InputStream input = file.getInputStream()) {
            byte[] signature = input.readNBytes(IMAGE_SIGNATURE_BYTES);
            if (!matchesImageSignature(ext.toLowerCase(), signature)) {
                throw new UploadException("The image file is invalid or does not match its file type.");
            }
        } catch (IOException e) {
            throw new UploadException("Could not read the image file. Please try again.");
        }

        return storeValidated(file, "product-images", ext);
    }

    private String storeValidated(MultipartFile file, String subfolder, String ext) {
        try {
            Path dir = Paths.get(uploadDir, subfolder).toAbsolutePath().normalize();
            Files.createDirectories(dir);
            String name = UUID.randomUUID().toString().replace("-", "") + "." + ext.toLowerCase();
            Path target = dir.resolve(name);
            file.transferTo(target.toFile());
            // Log only the stored filename, never the file contents or original name.
            log.info("Stored seller upload: {}/{}", subfolder, name);
            return "/uploads/" + subfolder + "/" + name;
        } catch (IOException e) {
            throw new UploadException("Could not store the file. Please try again.");
        }
    }

    private static boolean matchesImageSignature(String extension, byte[] bytes) {
        if (extension.equals("jpg") || extension.equals("jpeg")) {
            return bytes.length >= 3 && (bytes[0] & 0xFF) == 0xFF
                    && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF;
        }
        if (extension.equals("png")) {
            return bytes.length >= 8 && (bytes[0] & 0xFF) == 0x89
                    && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47
                    && bytes[4] == 0x0D && bytes[5] == 0x0A
                    && bytes[6] == 0x1A && bytes[7] == 0x0A;
        }
        return extension.equals("webp") && bytes.length >= IMAGE_SIGNATURE_BYTES
                && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P';
    }

    private static String extensionOf(String filename) {
        if (filename == null) return null;
        int dot = filename.lastIndexOf('.');
        return dot >= 0 && dot < filename.length() - 1 ? filename.substring(dot + 1) : null;
    }
}
