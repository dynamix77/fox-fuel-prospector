# Fox Fuel B2B Prospecting Application

A production-ready web application for systematically discovering and qualifying fuel-consuming businesses in the Philadelphia metro area and Southern New Jersey.

## System Architecture

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Data Sources  │    │   Frontend      │    │   External APIs │
│                 │    │   (React)       │    │                 │
│ • DOT Database  │    │                 │    │ • Apollo.io     │
│ • FAA Registry  │    │ • Dashboard     │    │ • Clearbit      │
│ • Municipal RFP │────┤ • Map View      │────│ • Hunter.io     │
│ • Permits       │    │ • Filters       │    │ • Zoho CRM      │
│ • LinkedIn      │    │ • Export        │    │                 │
└─────────────────┘    └─────────────────┘    └─────────────────┘
                                │
                                │
                       ┌─────────────────┐
                       │   Backend API   │
                       │   (Node.js)     │
                       │                 │
                       │ • Lead Engine   │
                       │ • Enrichment    │
                       │ • Classification│
                       │ • Scoring       │
                       └─────────────────┘
                                │
                       ┌─────────────────┐
                       │   PostgreSQL    │
                       │   Database      │
                       │                 │
                       │ • Companies     │
                       │ • Contacts      │
                       │ • Industries    │
                       │ • Scores        │
                       └─────────────────┘
```

## Features

- **Multi-Source Data Discovery**: Automated ingestion from DOT, FAA, municipal databases
- **Lead Enrichment**: Contact information via Apollo.io, Clearbit, Hunter.io
- **Industry Classification**: AI-powered categorization into target industries
- **Fuel Fit Scoring**: Weighted scoring algorithm for lead prioritization
- **Geographic Filtering**: Delivery area validation (Philadelphia metro + Southern NJ)
- **CRM Integration**: Automated sync to Zoho CRM with deduplication
- **Interactive Dashboard**: Map-based visualization with advanced filtering
- **Compliance Ready**: GDPR/CCPA compliant with opt-out support

## Target Industries

1. Transportation & Trucking
2. Construction & Heavy Equipment
3. Municipal & Government
4. Aviation & Ground Support
5. Manufacturing & Industrial
6. Warehousing & Logistics
7. Utilities & Infrastructure
8. Healthcare & Education
9. Data Centers & Tech Facilities
10. Marine & Rail

## Quick Start

```bash
# Clone and setup
git clone <repository-url>
cd fox-fuel-prospector
docker-compose up -d

# Access application
http://localhost:3000
```

## Documentation

- [Setup Guide](docs/setup.md)
- [API Documentation](docs/api.md)
- [Data Sources](docs/data-sources.md)
- [Compliance](docs/compliance.md)