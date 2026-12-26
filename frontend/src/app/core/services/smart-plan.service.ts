import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { API_BASE_URL } from '../api.config';

/** What we ask for. "avoid" is required: write "none" if there is nothing to avoid. */
export interface SmartPlanRequest {
  avoid: string;
  focus?: string;
}

/** A draft written by AI. The nutritionist checks it before a patient sees it. */
export interface SmartPlan {
  summary: string;
  diet: string;
  training: string;
  meals: { time: string; idea: string }[];
  checkFirst: string[];
}

/** Gets a draft plan from POST /pacientes/{id}/smart-plan. Nothing is saved. */
@Injectable({ providedIn: 'root' })
export class SmartPlanService {
  constructor(private readonly http: HttpClient) {}

  suggest(patientId: string, request: SmartPlanRequest): Observable<SmartPlan> {
    return this.http.post<SmartPlan>(`${API_BASE_URL}/pacientes/${patientId}/smart-plan`, request);
  }
}