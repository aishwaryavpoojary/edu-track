package com.college.tracker.config;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;

import java.io.IOException;

/**
 * Configures Spring Security for role-based access control, BCrypt password hashing,
 * session management, and custom Access Denied handling.
 */
@Configuration
@EnableWebSecurity
public class SecurityConfig {

    /**
     * Provides the BCrypt password encoder used to hash and verify all passwords.
     *
     * @return BCryptPasswordEncoder instance
     */
    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    /**
     * Exposes the Spring Security AuthenticationManager for our REST login endpoint.
     *
     * @param config Spring's AuthenticationConfiguration
     * @return configured AuthenticationManager
     * @throws Exception if configuration fails
     */
    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }

    /**
     * Handles HTTP 403 Access Denied responses: returns JSON for API calls and redirects
     * browser page visits to /access-denied.html.
     *
     * @return custom AccessDeniedHandler
     */
    @Bean
    public AccessDeniedHandler accessDeniedHandler() {
        return (HttpServletRequest request, HttpServletResponse response,
                org.springframework.security.access.AccessDeniedException ex) -> {
            String uri = request.getRequestURI();
            if (uri.startsWith("/api/")) {
                response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                response.setContentType("application/json");
                response.getWriter().write("{\"error\":\"Access Denied: You do not have permission for this action.\"}");
            } else {
                response.sendRedirect("/access-denied.html");
            }
        };
    }

    /**
     * Defines URL authorization rules for pages, static assets, and REST APIs.
     *
     * @param http HttpSecurity builder
     * @return built SecurityFilterChain
     * @throws Exception if filter configuration fails
     */
    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
            .csrf(csrf -> csrf.disable())
            .headers(headers -> headers.frameOptions(frame -> frame.sameOrigin()))
            .authorizeHttpRequests(auth -> auth
                // Public landing, login pages, static resources, and auth endpoints
                .requestMatchers(
                    "/", "/index.html", "/teacher-login.html", "/student-login.html",
                    "/access-denied.html", "/css/**", "/js/**", "/api/auth/**", "/h2-console/**"
                ).permitAll()
                // Teacher-only dashboard and APIs
                .requestMatchers("/teacher-dashboard.html", "/api/teacher/**").hasRole("TEACHER")
                // Student-only dashboard and APIs
                .requestMatchers("/student-dashboard.html", "/api/student/**").hasRole("STUDENT")
                // Any other request requires login
                .anyRequest().authenticated()
            )
            .exceptionHandling(ex -> ex
                .accessDeniedHandler(accessDeniedHandler())
                .authenticationEntryPoint((request, response, authException) -> {
                    if (request.getRequestURI().startsWith("/api/")) {
                        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                        response.setContentType("application/json");
                        response.getWriter().write("{\"error\":\"Please log in to continue.\"}");
                    } else {
                        response.sendRedirect("/index.html");
                    }
                })
            )
            .logout(logout -> logout
                .logoutUrl("/api/auth/logout")
                .invalidateHttpSession(true)
                .deleteCookies("JSESSIONID")
                .logoutSuccessHandler((req, res, auth) -> {
                    res.setStatus(HttpServletResponse.SC_OK);
                    res.setContentType("application/json");
                    res.getWriter().write("{\"message\":\"Logged out successfully\"}");
                })
            );

        return http.build();
    }
}
