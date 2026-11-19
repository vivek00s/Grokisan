package com.kisanfarm.model;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;

public class UserAddress {
    private Long id;
    private String userMobile;
    private String name;
    private String mobile;
    private String line1;
    private String line2;
    private String city;
    private String state;
    private String pincode;
    private String addressType; // HOME | WORK | FARM | OTHER

    @JsonProperty("isDefault")
    @JsonAlias({"default", "is_default"})
    private boolean isDefault;

    private Instant createdAt;
    private Instant updatedAt;

    public UserAddress() {}

    public UserAddress(Long id, String userMobile, String name, String mobile, String line1, String line2,
                       String city, String state, String pincode, String addressType, boolean isDefault,
                       Instant createdAt, Instant updatedAt) {
        this.id = id;
        this.userMobile = userMobile;
        this.name = name;
        this.mobile = mobile;
        this.line1 = line1;
        this.line2 = line2;
        this.city = city;
        this.state = state;
        this.pincode = pincode;
        this.addressType = addressType;
        this.isDefault = isDefault;
        this.createdAt = createdAt;
        this.updatedAt = updatedAt;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getUserMobile() { return userMobile; }
    public void setUserMobile(String userMobile) { this.userMobile = userMobile; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getMobile() { return mobile; }
    public void setMobile(String mobile) { this.mobile = mobile; }

    public String getLine1() { return line1; }
    public void setLine1(String line1) { this.line1 = line1; }

    public String getLine2() { return line2; }
    public void setLine2(String line2) { this.line2 = line2; }

    public String getCity() { return city; }
    public void setCity(String city) { this.city = city; }

    public String getState() { return state; }
    public void setState(String state) { this.state = state; }

    public String getPincode() { return pincode; }
    public void setPincode(String pincode) { this.pincode = pincode; }

    public String getAddressType() { return addressType; }
    public void setAddressType(String addressType) { this.addressType = addressType; }

    @JsonProperty("isDefault")
    public boolean isDefault() { return isDefault; }

    @JsonProperty("isDefault")
    public void setDefault(boolean aDefault) { isDefault = aDefault; }

    @JsonProperty("default")
    public boolean getDefault() { return isDefault; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
