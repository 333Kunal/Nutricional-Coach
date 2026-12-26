package com.nutricionalcoach.controller;

import com.nutricionalcoach.dto.SmartPlan;
import com.nutricionalcoach.dto.SmartPlanRequest;
import com.nutricionalcoach.service.SmartPlanException;
import com.nutricionalcoach.service.SmartPlanService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** POST /api/v1/pacientes/{id}/smart-plan returns a draft plan. Nothing is saved. */
@RestController
@RequestMapping("/api/v1/pacientes/{id}/smart-plan")
@CrossOrigin(origins = "http://localhost:4200")
public class SmartPlanController {

    private final SmartPlanService smartPlanService;

    public SmartPlanController(SmartPlanService smartPlanService) {
        this.smartPlanService = smartPlanService;
    }

    @PostMapping
    public SmartPlan suggest(@PathVariable String id, @RequestBody SmartPlanRequest request) {
        return smartPlanService.suggest(id, request);
    }

    /** Sends the message as JSON, so the screen can show it. */
    @ExceptionHandler(SmartPlanException.class)
    public ResponseEntity<Map<String, String>> handle(SmartPlanException e) {
        return ResponseEntity.status(e.getStatus()).body(Map.of("message", e.getMessage()));
    }
}