package com.kisanfarm.controller;

import com.kisanfarm.dao.UserAddressDao;
import com.kisanfarm.dao.UserDao;
import com.kisanfarm.model.User;
import com.kisanfarm.model.UserAddress;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/user")
public class UserController {

    private final UserDao userDao;
    private final UserAddressDao addressDao;

    public UserController(UserDao userDao, UserAddressDao addressDao) {
        this.userDao = userDao;
        this.addressDao = addressDao;
    }

    // ---------------- Profile ----------------

    @GetMapping("/profile")
    public ResponseEntity<?> getProfile(@RequestParam("mobile") String mobile) {
        if (mobile == null || mobile.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mobile number is required."));
        }
        Optional<User> userOpt = userDao.findByMobile(mobile.trim());
        if (userOpt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "User not found."));
        }
        User u = userOpt.get();
        Map<String, Object> resp = new HashMap<>();
        resp.put("id", u.getId());
        resp.put("mobile", u.getMobile());
        resp.put("name", u.getName());
        resp.put("email", u.getEmail());
        resp.put("role", u.getRole());
        return ResponseEntity.ok(resp);
    }

    @PutMapping("/profile")
    public ResponseEntity<?> updateProfile(@RequestBody Map<String, String> body) {
        String mobile = body.get("mobile");
        String name = body.get("name");
        String email = body.get("email");

        if (mobile == null || mobile.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mobile number is required."));
        }
        mobile = mobile.trim();
        Optional<User> userOpt = userDao.findByMobile(mobile);
        if (userOpt.isEmpty()) {
            User u = new User();
            u.setMobile(mobile);
            u.setName(name != null ? name.trim() : null);
            u.setEmail(email != null ? email.trim() : null);
            u.setRole("CUSTOMER");
            u.setActive(true);
            Long id = userDao.save(u);
            u.setId(id);
            return ResponseEntity.ok(u);
        }

        userDao.updateProfile(mobile, name != null ? name.trim() : null, email != null ? email.trim() : null);
        User u = userDao.findByMobile(mobile).orElse(null);
        return ResponseEntity.ok(u);
    }

    // ---------------- Addresses ----------------

    @GetMapping("/addresses")
    public ResponseEntity<List<UserAddress>> getAddresses(@RequestParam("mobile") String mobile) {
        if (mobile == null || mobile.isBlank()) {
            return ResponseEntity.ok(List.of());
        }
        return ResponseEntity.ok(addressDao.findByUserMobile(mobile.trim()));
    }

    @PostMapping("/addresses")
    public ResponseEntity<?> createAddress(@RequestBody UserAddress address) {
        String userMobile = address.getUserMobile();
        if (userMobile == null || userMobile.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "User mobile is required."));
        }
        userMobile = userMobile.trim();
        address.setUserMobile(userMobile);

        int count = addressDao.countByUserMobile(userMobile);
        if (count == 0 || address.isDefault()) {
            if (address.isDefault()) {
                addressDao.clearDefaults(userMobile);
            }
            address.setDefault(true);
        }

        Long id = addressDao.save(address);
        address.setId(id);
        return ResponseEntity.ok(address);
    }

    @PutMapping("/addresses/{id}")
    public ResponseEntity<?> updateAddress(@PathVariable("id") Long id, @RequestBody UserAddress address) {
        String userMobile = address.getUserMobile();
        if (userMobile == null || userMobile.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "User mobile is required."));
        }
        userMobile = userMobile.trim();
        address.setId(id);
        address.setUserMobile(userMobile);

        if (address.isDefault()) {
            addressDao.clearDefaults(userMobile);
        } else {
            // Check if this was the only address or default address
            List<UserAddress> existingList = addressDao.findByUserMobile(userMobile);
            if (existingList.size() <= 1) {
                address.setDefault(true);
            }
        }

        addressDao.update(address);
        return ResponseEntity.ok(address);
    }

    @DeleteMapping("/addresses/{id}")
    public ResponseEntity<?> deleteAddress(@PathVariable("id") Long id, @RequestParam("mobile") String mobile) {
        if (mobile == null || mobile.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mobile number is required."));
        }
        String userMobile = mobile.trim();
        Optional<UserAddress> target = addressDao.findById(id);
        addressDao.delete(id, userMobile);

        if (target.isPresent() && target.get().isDefault()) {
            List<UserAddress> remaining = addressDao.findByUserMobile(userMobile);
            if (!remaining.isEmpty()) {
                addressDao.setDefault(remaining.get(0).getId(), userMobile);
            }
        }
        return ResponseEntity.ok(Map.of("deleted", true, "id", id));
    }

    @PutMapping("/addresses/{id}/default")
    public ResponseEntity<?> setDefault(@PathVariable("id") Long id, @RequestParam("mobile") String mobile) {
        if (mobile == null || mobile.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Mobile number is required."));
        }
        addressDao.setDefault(id, mobile.trim());
        return ResponseEntity.ok(Map.of("success", true, "defaultAddressId", id));
    }
}
