package com.nutricionalcoach.dto;

/**
 * What the nutritionist sends to ask for a Smart Plan.
 *
 * @param avoid allergies, conditions and foods to leave out. Required: write "none" if there are none.
 * @param focus what this plan should help with, for example "easier breakfasts". Optional.
 */
public record SmartPlanRequest(String avoid, String focus) {
}