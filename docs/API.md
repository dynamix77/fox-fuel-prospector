# Fox Fuel Prospector - API Documentation

## Overview

The Fox Fuel Prospector API provides comprehensive endpoints for managing B2B fuel prospecting data, including companies, contacts, industries, and CRM integration.

**Base URL:** `http://localhost:5000/api`
**Authentication:** JWT Bearer Token

## Authentication

### Login
```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "user@company.com",
  "password": "password"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "uuid",
      "email": "user@company.com",
      "name": "John Doe"
    }
  }
}
```

### Using JWT Token
Include the token in the Authorization header:
```http
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

## Companies API

### List Companies
```http
GET /api/companies?limit=50&offset=0&industry_id=1&state=PA&in_delivery_area=true&min_fuel_score=60
```

**Query Parameters:**
- `limit` (number, default: 50): Number of results to return
- `offset` (number, default: 0): Number of results to skip
- `industry_id` (number): Filter by industry ID
- `state` (string): Filter by state (PA, NJ)
- `in_delivery_area` (boolean): Filter by delivery area
- `lead_status` (string): Filter by lead status (discovered, qualified, contacted, converted)
- `min_fuel_score` (number): Minimum fuel fit score
- `search` (string): Search company names
- `sort_by` (string): Sort field (name, fuel_fit_score, created_at, distance_from_hub_miles)
- `sort_order` (string): Sort order (ASC, DESC)

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "name": "ABC Trucking Co.",
      "legal_name": "ABC Trucking Company LLC",
      "website": "https://abctrucking.com",
      "phone": "(555) 123-4567",
      "email": "info@abctrucking.com",
      "street_address": "123 Main St",
      "city": "Philadelphia",
      "state": "PA",
      "zip_code": "19103",
      "latitude": 39.9526,
      "longitude": -75.1652,
      "industry_name": "Transportation & Trucking",
      "industry_classification": "Transportation & Trucking",
      "fleet_size": 25,
      "estimated_monthly_gallons": 15000,
      "fuel_fit_score": 85.5,
      "in_delivery_area": true,
      "distance_from_hub_miles": 12.5,
      "lead_status": "qualified",
      "contact_count": 3,
      "created_at": "2024-01-15T10:30:00Z"
    }
  ],
  "pagination": {
    "limit": 50,
    "offset": 0,
    "total": 1247
  }
}
```

### Get Company Details
```http
GET /api/companies/{id}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "name": "ABC Trucking Co.",
    "legal_name": "ABC Trucking Company LLC",
    "usdot_number": "123456",
    "website": "https://abctrucking.com",
    "phone": "(555) 123-4567",
    "email": "info@abctrucking.com",
    "street_address": "123 Main St",
    "city": "Philadelphia",
    "state": "PA",
    "zip_code": "19103",
    "county": "Philadelphia",
    "latitude": 39.9526,
    "longitude": -75.1652,
    "industry_id": 1,
    "industry_name": "Transportation & Trucking",
    "industry_classification": "Transportation & Trucking",
    "employee_count_range": "51-200",
    "annual_revenue_range": "$5M-$10M",
    "year_established": 1995,
    "fleet_size": 25,
    "equipment_count": 30,
    "facility_size_sqft": 50000,
    "backup_generator_kw": 100,
    "estimated_monthly_gallons": 15000,
    "fuel_fit_score": 85.5,
    "lead_temperature": "hot",
    "in_delivery_area": true,
    "distance_from_hub_miles": 12.5,
    "lead_status": "qualified",
    "last_contact_attempt": "2024-01-10T15:30:00Z",
    "next_follow_up": "2024-01-20T09:00:00Z",
    "zoho_account_id": "zoho_id_123",
    "last_zoho_sync": "2024-01-15T08:00:00Z",
    "created_at": "2024-01-15T10:30:00Z",
    "updated_at": "2024-01-16T14:20:00Z"
  }
}
```

### Create Company
```http
POST /api/companies
Content-Type: application/json

{
  "name": "New Company Inc.",
  "website": "https://newcompany.com",
  "phone": "(555) 987-6543",
  "email": "contact@newcompany.com",
  "street_address": "456 Industrial Blvd",
  "city": "Camden",
  "state": "NJ",
  "zip_code": "08103",
  "latitude": 39.9259,
  "longitude": -75.1196,
  "industry_id": 2,
  "fleet_size": 10,
  "estimated_monthly_gallons": 5000
}
```

### Update Company
```http
PUT /api/companies/{id}
Content-Type: application/json

{
  "fuel_fit_score": 92.0,
  "lead_status": "contacted",
  "next_follow_up": "2024-01-25T10:00:00Z"
}
```

### Update Fuel Fit Score
```http
PUT /api/companies/{id}/fuel-score
Content-Type: application/json

{
  "score": 88.5
}
```

### Get Company Statistics
```http
GET /api/companies/stats/overview
```

**Response:**
```json
{
  "success": true,
  "data": {
    "total_companies": 1247,
    "in_delivery_area": 892,
    "qualified_leads": 234,
    "contacted_leads": 89,
    "converted_leads": 12,
    "avg_fuel_score": 67.8,
    "total_estimated_gallons": 2450000
  }
}
```

## Contacts API

### List Contacts
```http
GET /api/contacts?company_id=uuid&is_decision_maker=true
```

**Query Parameters:**
- `company_id` (uuid): Filter by company
- `is_decision_maker` (boolean): Filter decision makers
- `purchasing_authority` (boolean): Filter by purchasing authority
- `title` (string): Search by title
- `limit`, `offset`: Pagination

### Get Contact Details
```http
GET /api/contacts/{id}
```

### Create Contact
```http
POST /api/contacts
Content-Type: application/json

{
  "company_id": "uuid",
  "first_name": "John",
  "last_name": "Smith",
  "title": "Fleet Manager",
  "email": "john.smith@company.com",
  "phone": "(555) 123-4567",
  "is_decision_maker": true,
  "purchasing_authority": true,
  "decision_influence_level": 4
}
```

## Industries API

### List Industries
```http
GET /api/industries
```

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "name": "Transportation & Trucking",
      "category": "Transportation",
      "fuel_demand_multiplier": 2.5,
      "company_count": 345
    }
  ]
}
```

## Dashboard API

### Get Dashboard Statistics
```http
GET /api/dashboard/stats
```

**Response:**
```json
{
  "success": true,
  "data": {
    "totalCompanies": 1247,
    "qualifiedLeads": 234,
    "totalEstimatedGallons": 2450000,
    "avgFuelScore": 67.8,
    "companyGrowth": 12.5,
    "leadGrowth": 8.3,
    "volumeGrowth": 15.2,
    "scoreGrowth": 2.1,
    "industryDistribution": [
      {
        "industry": "Transportation & Trucking",
        "count": 345,
        "percentage": 27.7
      }
    ],
    "geographicDistribution": [
      {
        "state": "PA",
        "count": 789,
        "estimated_gallons": 1680000
      },
      {
        "state": "NJ", 
        "count": 458,
        "estimated_gallons": 770000
      }
    ]
  }
}
```

### Get Recent Activity
```http
GET /api/dashboard/activity?limit=10
```

## Data Ingestion API

### Trigger DOT Ingestion
```http
POST /api/ingestion/dot/run
```

### Trigger FAA Ingestion
```http
POST /api/ingestion/faa/run
```

### Get Ingestion Status
```http
GET /api/ingestion/status
```

**Response:**
```json
{
  "success": true,
  "data": {
    "dot": {
      "lastRun": "2024-01-15T02:00:00Z",
      "status": "completed",
      "recordsProcessed": 1247,
      "recordsCreated": 45,
      "recordsUpdated": 23
    },
    "faa": {
      "lastRun": "2024-01-15T03:00:00Z",
      "status": "completed",
      "recordsProcessed": 89,
      "recordsCreated": 12,
      "recordsUpdated": 5
    }
  }
}
```

## Lead Enrichment API

### Enrich Company with Apollo
```http
POST /api/enrichment/apollo/company/{company_id}
```

### Bulk Enrich Companies
```http
POST /api/enrichment/apollo/bulk
Content-Type: application/json

{
  "company_ids": ["uuid1", "uuid2", "uuid3"],
  "enrich_contacts": true
}
```

## CRM Integration API

### Sync Company to Zoho
```http
POST /api/crm/zoho/sync/company/{company_id}
```

### Sync Contact to Zoho
```http
POST /api/crm/zoho/sync/contact/{contact_id}
```

### Bulk Sync to Zoho
```http
POST /api/crm/zoho/sync/bulk
Content-Type: application/json

{
  "sync_companies": true,
  "sync_contacts": true,
  "filters": {
    "lead_status": "qualified",
    "min_fuel_score": 60
  }
}
```

### Get Zoho Sync Status
```http
GET /api/crm/zoho/status
```

## Export API

### Export Companies to CSV
```http
GET /api/export/companies/csv?filters=encoded_filters
```

### Export Companies to PDF
```http
POST /api/export/companies/pdf
Content-Type: application/json

{
  "filters": {
    "industry_id": 1,
    "min_fuel_score": 60
  },
  "include_contacts": true,
  "template": "detailed"
}
```

## Fuel Fit Scoring API

### Calculate Score for Company
```http
POST /api/scoring/calculate/{company_id}
```

### Bulk Calculate Scores
```http
POST /api/scoring/bulk-calculate
Content-Type: application/json

{
  "company_ids": ["uuid1", "uuid2"],
  "recalculate_all": false
}
```

### Get Score Report
```http
GET /api/scoring/report/{company_id}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "company": {
      "id": "uuid",
      "name": "ABC Trucking Co.",
      "industry": "Transportation & Trucking"
    },
    "score": 85.5,
    "interpretation": {
      "level": "hot",
      "description": "High-priority lead with excellent fuel potential"
    },
    "breakdown": {
      "industryType": 90,
      "fleetSize": 80,
      "facilitySize": 70,
      "location": 95,
      "estimatedVolume": 85,
      "decisionMakers": 75
    },
    "factors": {
      "industryType": 0.25,
      "fleetSize": 0.20,
      "facilitySize": 0.15,
      "location": 0.15,
      "estimatedVolume": 0.15,
      "decisionMakers": 0.10
    },
    "recommendations": [
      "High-value industry - prioritize outreach efforts",
      "Large fleet detected - offer fleet fuel management services"
    ]
  }
}
```

## Error Handling

All API endpoints return errors in a consistent format:

```json
{
  "success": false,
  "error": "Error message",
  "code": "ERROR_CODE",
  "details": {
    "field": "validation error details"
  }
}
```

### Common HTTP Status Codes
- `200 OK`: Successful request
- `201 Created`: Resource created successfully
- `400 Bad Request`: Invalid request data
- `401 Unauthorized`: Authentication required
- `403 Forbidden`: Insufficient permissions
- `404 Not Found`: Resource not found
- `422 Unprocessable Entity`: Validation errors
- `429 Too Many Requests`: Rate limit exceeded
- `500 Internal Server Error`: Server error

## Rate Limiting

API endpoints are rate-limited to prevent abuse:
- **Default**: 100 requests per 15 minutes per IP
- **Authentication**: 1000 requests per hour per user
- **Data ingestion**: Lower limits apply for bulk operations

Rate limit headers are included in responses:
```http
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 87
X-RateLimit-Reset: 1642694400
```

## Webhooks

### Company Updates
Register webhooks to receive notifications when companies are updated:

```http
POST /api/webhooks/register
Content-Type: application/json

{
  "url": "https://your-app.com/webhook/company-updated",
  "events": ["company.created", "company.updated", "company.scored"],
  "secret": "your_webhook_secret"
}
```

Webhook payload example:
```json
{
  "event": "company.updated",
  "timestamp": "2024-01-15T10:30:00Z",
  "data": {
    "company_id": "uuid",
    "changes": ["fuel_fit_score", "lead_status"]
  }
}
```