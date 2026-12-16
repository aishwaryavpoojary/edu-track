package com.college.tracker;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Main entry point for the Student Academic Performance and Progress Tracking System.
 * Boots the embedded Tomcat server, initializes JPA repositories, and configures security.
 */
@SpringBootApplication
public class StudentTrackerApplication {

    /**
     * Launches the Spring Boot application.
     *
     * @param args command-line arguments passed at startup
     */
    public static void main(String[] args) {
        SpringApplication.run(StudentTrackerApplication.class, args);
    }
}
