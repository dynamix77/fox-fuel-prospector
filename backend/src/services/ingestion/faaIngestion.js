const axios = require('axios');
const Company = require('../../models/Company');
const { cache } = require('../../database/redis');
const logger = require('../../utils/logger');
const { calculateFuelFitScore } = require('../scoring/fuelFitScoring');
const { isInDeliveryArea } = require('../geo/deliveryArea');

class FAAIngestionService {
  constructor() {
    this.baseUrl = 'https://registry.faa.gov/aircraftinquiry';
    this.rateLimit = 200; // requests per hour
    this.requestCount = 0;
    this.lastReset = Date.now();
  }

  async checkRateLimit() {
    const now = Date.now();
    const hourInMs = 60 * 60 * 1000;
    
    if (now - this.lastReset > hourInMs) {
      this.requestCount = 0;
      this.lastReset = now;
    }

    if (this.requestCount >= this.rateLimit) {
      const waitTime = hourInMs - (now - this.lastReset);
      throw new Error(`Rate limit exceeded. Wait ${Math.ceil(waitTime / 1000)} seconds`);
    }

    this.requestCount++;
  }

  async searchAircraft(params = {}) {
    try {
      await this.checkRateLimit();

      const searchParams = {
        NNumbertxt: params.nNumber || '',
        Serialtxt: params.serial || '',
        MakeModeltxt: params.makeModel || '',
        State: params.state || 'PA,NJ',
        Country: 'US',
        StatusGrp: 'Valid',
        'CertificationStatus[]': ['1', '2', '3'], // Valid certificates
        ...params
      };

      const response = await axios.get(`${this.baseUrl}/NNumSQL.asp`, {
        params: searchParams,
        timeout: 30000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });

      return this.parseAircraftResults(response.data);
    } catch (error) {
      logger.error('FAA aircraft search error:', error);
      throw error;
    }
  }

  parseAircraftResults(html) {
    // Parse HTML response from FAA registry
    const aircraft = [];
    
    // FAA returns data in table format
    const lines = html.split('\n');
    let inDataSection = false;
    
    for (const line of lines) {
      if (line.includes('<table') && line.includes('aircraft')) {
        inDataSection = true;
        continue;
      }
      
      if (line.includes('</table>') && inDataSection) {
        inDataSection = false;
        continue;
      }
      
      if (inDataSection && line.includes('<tr>')) {
        try {
          const aircraftData = this.extractAircraftData(line);
          if (aircraftData && this.isValidAircraft(aircraftData)) {
            aircraft.push(aircraftData);
          }
        } catch (error) {
          logger.warn('Error parsing aircraft data:', error);
        }
      }
    }

    return aircraft;
  }

  extractAircraftData(htmlRow) {
    // Extract data from HTML table row
    const cellRegex = /<td[^>]*>(.*?)<\/td>/gi;
    const cells = [];
    let match;
    
    while ((match = cellRegex.exec(htmlRow)) !== null) {
      cells.push(match[1].replace(/<[^>]*>/g, '').trim());
    }
    
    if (cells.length < 10) return null;
    
    return {
      nNumber: cells[0],
      serial: cells[1],
      aircraftMfr: cells[2],
      aircraftModel: cells[3],
      engineMfr: cells[4],
      engineModel: cells[5],
      yearMfr: parseInt(cells[6]) || null,
      typeRegistrant: cells[7],
      registrantName: cells[8],
      registrantAddress: this.parseAddress(cells[9]),
      registrantState: cells[10],
      registrantZip: cells[11],
      aircraftType: cells[12],
      engineType: cells[13],
      status: cells[14],
      modeSCode: cells[15],
      fractionalOwner: cells[16],
      lastActionDate: cells[17],
      certIssueDate: cells[18],
      certification: cells[19]
    };
  }

  parseAddress(addressString) {
    // Parse address string into components
    if (!addressString) return null;
    
    const parts = addressString.split(',').map(s => s.trim());
    return {
      street: parts.slice(0, -2).join(', '),
      city: parts[parts.length - 2],
      full: addressString
    };
  }

  isValidAircraft(aircraft) {
    return (
      aircraft.registrantName &&
      aircraft.registrantState &&
      ['PA', 'NJ'].includes(aircraft.registrantState) &&
      aircraft.status === 'Valid' &&
      this.isCommercialOperation(aircraft)
    );
  }

  isCommercialOperation(aircraft) {
    const commercialTypes = [
      'Corporation',
      'LLC',
      'Partnership',
      'Government',
      'Non Citizen Corporation'
    ];
    
    const commercialIndicators = [
      'AVIATION', 'AIRWAYS', 'HELICOPTER', 'CHARTER', 'CARGO',
      'TRANSPORT', 'SERVICES', 'OPERATIONS', 'AMBULANCE'
    ];
    
    const isCommercialType = commercialTypes.includes(aircraft.typeRegistrant);
    const hasCommercialName = commercialIndicators.some(indicator => 
      aircraft.registrantName.toUpperCase().includes(indicator)
    );
    
    return isCommercialType || hasCommercialName;
  }

  async processAircraft(aircraftList) {
    const results = {
      processed: 0,
      created: 0,
      updated: 0,
      errors: 0
    };

    // Group aircraft by registrant to create companies
    const companiesByRegistrant = this.groupAircraftByRegistrant(aircraftList);
    
    for (const [registrantKey, aircraftGroup] of Object.entries(companiesByRegistrant)) {
      try {
        await this.processAviationCompany(aircraftGroup);
        results.processed++;
      } catch (error) {
        logger.error('Error processing aviation company:', error);
        results.errors++;
      }
    }

    return results;
  }

  groupAircraftByRegistrant(aircraftList) {
    const groups = {};
    
    for (const aircraft of aircraftList) {
      const key = `${aircraft.registrantName}_${aircraft.registrantState}_${aircraft.registrantZip}`;
      
      if (!groups[key]) {
        groups[key] = {
          registrant: aircraft,
          aircraft: []
        };
      }
      
      groups[key].aircraft.push(aircraft);
    }
    
    return groups;
  }

  async processAviationCompany(aircraftGroup) {
    const { registrant, aircraft } = aircraftGroup;
    const dataSourceId = await this.getDataSourceId();
    
    // Check if company already exists
    const externalId = `${registrant.registrantName}_${registrant.registrantState}`;
    let company = await Company.findByExternalId(externalId, dataSourceId);
    
    const companyData = this.mapAviationToCompany(registrant, aircraft);
    
    if (company) {
      // Update existing company
      company = await Company.update(company.id, companyData);
      logger.info(`Updated existing aviation company: ${registrant.registrantName}`);
    } else {
      // Create new company
      company = await Company.create(companyData);
      
      // Link to data source
      await this.linkCompanyToDataSource(company.id, externalId, dataSourceId);
      logger.info(`Created new aviation company: ${registrant.registrantName}`);
    }

    // Calculate and update fuel fit score
    const fuelScore = await calculateFuelFitScore(company);
    await Company.updateFuelFitScore(company.id, fuelScore);

    return company;
  }

  mapAviationToCompany(registrant, aircraft) {
    const coordinates = this.estimateCoordinates(registrant);
    const fleetSize = aircraft.length;
    
    return {
      name: registrant.registrantName,
      legal_name: registrant.registrantName,
      faa_identifier: aircraft.map(a => a.nNumber).join(','),
      street_address: registrant.registrantAddress?.street,
      city: registrant.registrantAddress?.city,
      state: registrant.registrantState,
      zip_code: registrant.registrantZip,
      latitude: coordinates?.lat,
      longitude: coordinates?.lng,
      industry_id: 4, // Aviation & Ground Support
      industry_classification: 'Aviation & Ground Support',
      fleet_size: fleetSize,
      equipment_count: fleetSize,
      employee_count_range: this.estimateEmployeeRange(fleetSize),
      estimated_monthly_gallons: this.estimateMonthlyJetFuelUsage(aircraft),
      in_delivery_area: isInDeliveryArea(coordinates?.lat, coordinates?.lng),
      distance_from_hub_miles: this.calculateDistanceFromHub(coordinates?.lat, coordinates?.lng),
      lead_status: 'discovered',
      created_by: 'system'
    };
  }

  estimateCoordinates(registrant) {
    // In production, use geocoding service
    // For now, return approximate coordinates for PA/NJ
    const stateCoords = {
      PA: { lat: 40.2732, lng: -76.8755 },
      NJ: { lat: 40.2206, lng: -74.7563 }
    };
    
    return stateCoords[registrant.registrantState] || null;
  }

  estimateEmployeeRange(fleetSize) {
    if (fleetSize <= 2) return '1-10';
    if (fleetSize <= 5) return '11-50';
    if (fleetSize <= 15) return '51-200';
    if (fleetSize <= 30) return '201-500';
    return '500+';
  }

  estimateMonthlyJetFuelUsage(aircraft) {
    let totalGallons = 0;
    
    for (const plane of aircraft) {
      // Estimate based on aircraft type
      let gallonsPerHour = 50; // Default small aircraft
      
      if (plane.aircraftType?.includes('Helicopter')) {
        gallonsPerHour = 30;
      } else if (plane.aircraftType?.includes('Turbo')) {
        gallonsPerHour = 100;
      } else if (plane.aircraftType?.includes('Jet')) {
        gallonsPerHour = 200;
      }
      
      // Assume 50 hours of flight time per month
      const hoursPerMonth = 50;
      totalGallons += gallonsPerHour * hoursPerMonth;
    }
    
    return Math.round(totalGallons);
  }

  calculateDistanceFromHub(lat, lng) {
    // Fox Fuel hub coordinates (approximate Philadelphia area)
    const hubLat = 39.9526;
    const hubLng = -75.1652;
    
    if (!lat || !lng) return null;
    
    const deltaLat = lat - hubLat;
    const deltaLng = lng - hubLng;
    const distance = Math.sqrt(deltaLat * deltaLat + deltaLng * deltaLng) * 69;
    
    return Math.round(distance * 100) / 100;
  }

  async getDataSourceId() {
    const cacheKey = 'data_source:faa';
    let dataSourceId = await cache.get(cacheKey);
    
    if (!dataSourceId) {
      const { query } = require('../../database/connection');
      const result = await query('SELECT id FROM data_sources WHERE name = $1', ['FAA Registry']);
      dataSourceId = result.rows[0]?.id;
      
      if (dataSourceId) {
        await cache.set(cacheKey, dataSourceId, 3600);
      }
    }
    
    return dataSourceId;
  }

  async linkCompanyToDataSource(companyId, externalId, dataSourceId) {
    const { query } = require('../../database/connection');
    
    await query(
      `INSERT INTO company_data_sources (company_id, data_source_id, external_id, confidence_score)
       VALUES ($1, $2, $3, $4)`,
      [companyId, dataSourceId, externalId, 0.90]
    );
  }

  async runFullIngestion() {
    try {
      logger.info('Starting FAA full ingestion');
      
      const states = ['PA', 'NJ'];
      let totalProcessed = 0;
      
      for (const state of states) {
        logger.info(`Processing aircraft for state: ${state}`);
        
        const aircraft = await this.searchAircraft({ state });
        const results = await this.processAircraft(aircraft);
        
        totalProcessed += results.processed;
        logger.info(`State ${state} results:`, results);
      }
      
      logger.info(`FAA ingestion completed. Total processed: ${totalProcessed}`);
      return { success: true, totalProcessed };
    } catch (error) {
      logger.error('FAA full ingestion failed:', error);
      throw error;
    }
  }
}

module.exports = FAAIngestionService;