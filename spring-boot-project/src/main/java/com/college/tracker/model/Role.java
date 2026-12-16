package com.college.tracker.model;

/**
 * Defines the two user roles supported by the system.
 * TEACHER has full admin privileges; STUDENT has read-only access to their own records.
 */
public enum Role {
    TEACHER,
    STUDENT
}
