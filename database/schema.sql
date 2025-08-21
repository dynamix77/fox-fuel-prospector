-- Fox Fuel Prospecting Database Schema
-- PostgreSQL 14+

-- Create database and extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "postgis";

-- Industries lookup table
CREATE TABLE industries (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    category VARCHAR(50) NOT NULL,
    fuel_demand_multiplier DECIMAL(3,2) DEFAULT 1.0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Data sources tracking
CREATE TABLE data_sources (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    type VARCHAR(50) NOT NULL, -- 'api', 'scraper', 'manual', 'import'
    base_url VARCHAR(500),
    last_sync TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN DEFAULT true,
    rate_limit_per_hour INTEGER DEFAULT 1000,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Companies table
CREATE TABLE companies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    legal_name VARCHAR(255),
    duns_number VARCHAR(20),
    ein VARCHAR(20),
    usdot_number VARCHAR(20),
    faa_identifier VARCHAR(20),
    website VARCHAR(500),
    phone VARCHAR(20),
    email VARCHAR(255),
    
    -- Address information
    street_address VARCHAR(255),
    city VARCHAR(100),
    state VARCHAR(2),
    zip_code VARCHAR(10),
    county VARCHAR(100),
    latitude DECIMAL(10, 8),
    longitude DECIMAL(11, 8),
    geom GEOMETRY(POINT, 4326),
    
    -- Business details
    industry_id INTEGER REFERENCES industries(id),
    industry_classification VARCHAR(100),
    employee_count_range VARCHAR(20), -- '1-10', '11-50', '51-200', etc.
    annual_revenue_range VARCHAR(20), -- '$1M-$5M', '$5M-$10M', etc.
    year_established INTEGER,
    
    -- Fuel demand indicators
    fleet_size INTEGER,
    equipment_count INTEGER,
    facility_size_sqft INTEGER,
    backup_generator_kw INTEGER,
    estimated_monthly_gallons INTEGER,
    
    -- Lead scoring
    fuel_fit_score DECIMAL(5,2) DEFAULT 0,
    lead_temperature VARCHAR(10) DEFAULT 'cold', -- 'hot', 'warm', 'cold'
    
    -- Service area validation
    in_delivery_area BOOLEAN DEFAULT false,
    distance_from_hub_miles DECIMAL(6,2),
    
    -- Status tracking
    lead_status VARCHAR(20) DEFAULT 'discovered', -- 'discovered', 'qualified', 'contacted', 'converted', 'rejected'
    last_contact_attempt TIMESTAMP WITH TIME ZONE,
    next_follow_up TIMESTAMP WITH TIME ZONE,
    
    -- CRM integration
    zoho_account_id VARCHAR(50),
    last_zoho_sync TIMESTAMP WITH TIME ZONE,
    
    -- Compliance
    opted_out BOOLEAN DEFAULT false,
    gdpr_consent BOOLEAN,
    data_retention_until TIMESTAMP WITH TIME ZONE,
    
    -- Audit trail
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_by VARCHAR(100),
    updated_by VARCHAR(100)
);

-- Contacts table
CREATE TABLE contacts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    
    -- Personal information
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    full_name VARCHAR(200),
    title VARCHAR(100),
    department VARCHAR(100),
    
    -- Contact information
    email VARCHAR(255),
    phone VARCHAR(20),
    mobile_phone VARCHAR(20),
    linkedin_url VARCHAR(500),
    
    -- Decision maker indicators
    is_decision_maker BOOLEAN DEFAULT false,
    decision_influence_level INTEGER CHECK (decision_influence_level BETWEEN 1 AND 5),
    purchasing_authority BOOLEAN DEFAULT false,
    
    -- Contact preferences
    preferred_contact_method VARCHAR(20), -- 'email', 'phone', 'linkedin'
    best_contact_time VARCHAR(50),
    opted_out BOOLEAN DEFAULT false,
    
    -- CRM integration
    zoho_contact_id VARCHAR(50),
    last_zoho_sync TIMESTAMP WITH TIME ZONE,
    
    -- Audit trail
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_by VARCHAR(100),
    updated_by VARCHAR(100)
);

-- Company data sources junction table
CREATE TABLE company_data_sources (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    data_source_id INTEGER NOT NULL REFERENCES data_sources(id),
    external_id VARCHAR(100),
    source_url VARCHAR(500),
    confidence_score DECIMAL(3,2) DEFAULT 1.0,
    data_freshness TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Lead activities tracking
CREATE TABLE lead_activities (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
    
    activity_type VARCHAR(50) NOT NULL, -- 'email', 'call', 'meeting', 'note', 'proposal'
    subject VARCHAR(255),
    description TEXT,
    outcome VARCHAR(100),
    
    -- Scheduling
    scheduled_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    
    -- Follow-up
    requires_follow_up BOOLEAN DEFAULT false,
    follow_up_date TIMESTAMP WITH TIME ZONE,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_by VARCHAR(100)
);

-- Fuel consumption estimates
CREATE TABLE fuel_estimates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    
    fuel_type VARCHAR(20) NOT NULL, -- 'diesel', 'gasoline', 'heating_oil'
    estimated_monthly_gallons INTEGER,
    estimated_annual_gallons INTEGER,
    
    -- Estimation methodology
    estimation_method VARCHAR(50), -- 'fleet_based', 'facility_based', 'industry_avg', 'manual'
    confidence_level DECIMAL(3,2),
    
    -- Seasonal factors
    seasonal_variation BOOLEAN DEFAULT false,
    peak_months INTEGER[], -- Array of months (1-12)
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Competitive intelligence
CREATE TABLE competitors (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    market_share_percent DECIMAL(5,2),
    pricing_tier VARCHAR(20), -- 'premium', 'standard', 'budget'
    service_area TEXT,
    strengths TEXT[],
    weaknesses TEXT[],
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Company competitor relationships
CREATE TABLE company_competitors (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    competitor_id INTEGER NOT NULL REFERENCES competitors(id),
    relationship_type VARCHAR(50), -- 'current_supplier', 'past_supplier', 'competitor_target'
    contract_end_date DATE,
    satisfaction_level INTEGER CHECK (satisfaction_level BETWEEN 1 AND 5),
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX idx_companies_geom ON companies USING GIST (geom);
CREATE INDEX idx_companies_industry ON companies(industry_id);
CREATE INDEX idx_companies_lead_status ON companies(lead_status);
CREATE INDEX idx_companies_fuel_fit_score ON companies(fuel_fit_score DESC);
CREATE INDEX idx_companies_in_delivery_area ON companies(in_delivery_area);
CREATE INDEX idx_companies_created_at ON companies(created_at);
CREATE INDEX idx_contacts_company_id ON contacts(company_id);
CREATE INDEX idx_contacts_email ON contacts(email);
CREATE INDEX idx_lead_activities_company_id ON lead_activities(company_id);
CREATE INDEX idx_lead_activities_created_at ON lead_activities(created_at);
CREATE INDEX idx_company_data_sources_company_id ON company_data_sources(company_id);

-- Triggers for updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_companies_updated_at BEFORE UPDATE ON companies FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_contacts_updated_at BEFORE UPDATE ON contacts FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_fuel_estimates_updated_at BEFORE UPDATE ON fuel_estimates FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Insert default industries
INSERT INTO industries (name, category, fuel_demand_multiplier) VALUES
('Transportation & Trucking', 'Transportation', 2.5),
('Construction & Heavy Equipment', 'Construction', 2.0),
('Municipal & Government', 'Government', 1.8),
('Aviation & Ground Support', 'Aviation', 1.5),
('Manufacturing & Industrial', 'Manufacturing', 1.7),
('Warehousing & Logistics', 'Logistics', 1.6),
('Utilities & Infrastructure', 'Utilities', 2.2),
('Healthcare & Education', 'Healthcare', 1.3),
('Data Centers & Tech', 'Technology', 1.4),
('Marine & Rail', 'Transportation', 2.3),
('Agriculture', 'Agriculture', 1.9),
('Waste Management', 'Utilities', 2.1);

-- Insert default data sources
INSERT INTO data_sources (name, type, base_url) VALUES
('USDOT Carrier Database', 'api', 'https://safer.fmcsa.dot.gov/'),
('FAA Registry', 'api', 'https://registry.faa.gov/'),
('Pennsylvania Municipal RFPs', 'scraper', 'https://www.emarketplace.state.pa.us/'),
('New Jersey Municipal Bids', 'scraper', 'https://www.njstart.gov/'),
('Philadelphia Business Licenses', 'api', 'https://www.phila.gov/departments/department-of-licenses-and-inspections/'),
('Apollo.io', 'api', 'https://api.apollo.io/'),
('Clearbit', 'api', 'https://person.clearbit.com/'),
('Hunter.io', 'api', 'https://api.hunter.io/');

-- Create view for enriched companies
CREATE VIEW companies_enriched AS
SELECT 
    c.*,
    i.name as industry_name,
    i.category as industry_category,
    i.fuel_demand_multiplier,
    COUNT(ct.id) as contact_count,
    COUNT(CASE WHEN ct.is_decision_maker THEN 1 END) as decision_maker_count,
    MAX(fe.estimated_monthly_gallons) as max_monthly_gallons,
    STRING_AGG(DISTINCT ds.name, ', ') as data_source_names
FROM companies c
LEFT JOIN industries i ON c.industry_id = i.id
LEFT JOIN contacts ct ON c.id = ct.company_id AND ct.opted_out = false
LEFT JOIN fuel_estimates fe ON c.id = fe.company_id
LEFT JOIN company_data_sources cds ON c.id = cds.company_id
LEFT JOIN data_sources ds ON cds.data_source_id = ds.id
GROUP BY c.id, i.id;