package com.nutricionalcoach.service;

import org.springframework.http.HttpStatus;

/** A Smart Plan problem, with a message that can be shown to the user. */
public class SmartPlanException extends RuntimeException {

    private final HttpStatus status;

    public SmartPlanException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}