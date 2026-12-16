package com.college.tracker.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;

/**
 * Encrypts and decrypts student passwords with AES-256-GCM so authorized teachers
 * can view their students' passwords while keeping BCrypt hashes for login authentication.
 */
@Service
public class PasswordVaultService {

    private static final int IV_LENGTH = 12;
    private static final int TAG_BITS = 128;

    private final SecretKeySpec secretKey;
    private final SecureRandom secureRandom = new SecureRandom();

    /**
     * Derives a 256-bit AES key from the configured application vault secret.
     *
     * @param vaultSecret secret string from application.properties or environment variable
     * @throws Exception if SHA-256 algorithm is unavailable
     */
    public PasswordVaultService(@Value("${app.vault.secret:academic-tracker-default-vault-key}") String vaultSecret) throws Exception {
        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        byte[] keyBytes = sha.digest(vaultSecret.getBytes(StandardCharsets.UTF_8));
        this.secretKey = new SecretKeySpec(keyBytes, "AES");
    }

    /**
     * Encrypts a plaintext student password into a compact Base64 payload (iv.ciphertextWithTag).
     *
     * @param plainText raw student password
     * @return encrypted payload string
     */
    public String encrypt(String plainText) {
        if (plainText == null) return null;
        try {
            byte[] iv = new byte[IV_LENGTH];
            secureRandom.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, secretKey, new GCMParameterSpec(TAG_BITS, iv));
            byte[] encrypted = cipher.doFinal(plainText.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(iv) + "." + Base64.getEncoder().encodeToString(encrypted);
        } catch (Exception ex) {
            return null;
        }
    }

    /**
     * Decrypts a stored password payload for display to the owning teacher.
     *
     * @param payload stored encrypted payload
     * @return plaintext password or null if unavailable
     */
    public String decrypt(String payload) {
        if (payload == null || !payload.contains(".")) return null;
        try {
            String[] parts = payload.split("\\.", 2);
            byte[] iv = Base64.getDecoder().decode(parts[0]);
            byte[] encrypted = Base64.getDecoder().decode(parts[1]);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, secretKey, new GCMParameterSpec(TAG_BITS, iv));
            byte[] decrypted = cipher.doFinal(encrypted);
            return new String(decrypted, StandardCharsets.UTF_8);
        } catch (Exception ex) {
            return null;
        }
    }
}
