package com.kisanfarm.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.nio.file.Paths;

/**
 * Serves the React single-page app for client-side routes.
 *
 * React Router owns paths like /products, /cart, /admin/login, /seller/login.
 * Without this, a direct visit or a browser refresh on those paths makes Spring
 * look for a physical file and return 404. Here we forward them to index.html so
 * React can render the right page.
 *
 * REST endpoints under /api/** are untouched, and real static assets
 * (/assets/**, favicon, /uploads/**) are still served normally because the
 * resource handlers resolve them before these view controllers.
 */
@Configuration
public class SpaForwardingConfig implements WebMvcConfigurer {

    @Value("${kisanfarm.upload.dir:uploads}")
    private String uploadDir;

    /** Serve uploaded seller documents from the on-disk upload directory. */
    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        String location = Paths.get(uploadDir).toAbsolutePath().normalize().toUri().toString();
        if (!location.endsWith("/")) {
            location += "/";
        }
        registry.addResourceHandler("/uploads/**").addResourceLocations(location);
    }

    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        // Buyer routes
        registry.addViewController("/products").setViewName("forward:/index.html");
        registry.addViewController("/products/**").setViewName("forward:/index.html");
        registry.addViewController("/cart").setViewName("forward:/index.html");
        registry.addViewController("/checkout").setViewName("forward:/index.html");
        registry.addViewController("/order-success").setViewName("forward:/index.html");
        registry.addViewController("/login").setViewName("forward:/index.html");
        registry.addViewController("/verify").setViewName("forward:/index.html");
        registry.addViewController("/sell-with-us").setViewName("forward:/index.html");

        // Admin routes
        registry.addViewController("/admin").setViewName("forward:/index.html");
        registry.addViewController("/admin/**").setViewName("forward:/index.html");

        // Seller routes
        registry.addViewController("/seller").setViewName("forward:/index.html");
        registry.addViewController("/seller/**").setViewName("forward:/index.html");
    }
}
