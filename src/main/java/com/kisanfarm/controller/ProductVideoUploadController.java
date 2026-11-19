package com.kisanfarm.controller;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Handles product video uploads for sellers and stores them in /uploads/product-videos/.
 */
@RestController
public class ProductVideoUploadController {

    private static final Logger log = LoggerFactory.getLogger(ProductVideoUploadController.class);

    private static final Set<String> ALLOWED_EXTENSIONS = Set.of(
            "mp4", "webm", "ogg", "mov", "m4v", "avi", "mkv"
    );

    private static final long MAX_VIDEO_BYTES = 250L * 1024 * 1024; // 250 MB

    @Value("${kisanfarm.upload.dir:uploads}")
    private String uploadDir;

    @PostMapping({"/seller/products/upload-video", "/api/seller/products/upload-video"})
    public ResponseEntity<Map<String, Object>> uploadProductVideo(
            @RequestParam("video") MultipartFile file) {

        if (file == null || file.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("status", 0, "message", "Please select a video file to upload."));
        }

        if (file.getSize() > MAX_VIDEO_BYTES) {
            return ResponseEntity.badRequest().body(Map.of("status", 0, "message", "Video file size exceeds 250 MB limit."));
        }

        String originalName = file.getOriginalFilename();
        String ext = "";
        if (originalName != null && originalName.lastIndexOf('.') >= 0) {
            ext = originalName.substring(originalName.lastIndexOf('.') + 1).toLowerCase();
        }

        if (!ALLOWED_EXTENSIONS.contains(ext)) {
            return ResponseEntity.badRequest().body(Map.of("status", 0, "message", "Only MP4, WebM, MOV, and OGG video formats are supported."));
        }

        try {
            Path dir = Paths.get(uploadDir, "product-videos").toAbsolutePath().normalize();
            Files.createDirectories(dir);
            String fileName = UUID.randomUUID().toString().replace("-", "") + "." + ext;
            Path target = dir.resolve(fileName);
            file.transferTo(target.toFile());
            String webPath = "/uploads/product-videos/" + fileName;
            log.info("Uploaded product demonstration video: {}", webPath);
            return ResponseEntity.ok(Map.of(
                    "status", 1,
                    "url", webPath,
                    "message", "Video uploaded successfully."
            ));
        } catch (IOException e) {
            log.error("Failed to store video upload", e);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("status", 0, "message", "Failed to store video file. Please try again."));
        }
    }
}
