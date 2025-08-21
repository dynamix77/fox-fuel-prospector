const axios = require('axios');
const cheerio = require('cheerio');
const Company = require('../../models/Company');
const { cache } = require('../../database/redis');
const logger = require('../../utils/logger');
const { calculateFuelFitScore } = require('../scoring/fuelFitScoring');
const { isInDeliveryArea } = require('../geo/deliveryArea');

class DOTIngestionService {
  constructor() {
    this.baseUrl = 'https://safer.fmcsa.dot.gov';
    this.rateLimit = 100; // requests per hour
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

  async searchCarriers(params = {}) {
    try {
      await this.checkRateLimit();

      const searchParams = {
        searchType: 'ANY',
        query_type: 'queryCarrierSnapshot',
        query_param: 'USDOT',
        query_string: params.usdotNumber || '',
        state: params.state || 'PA,NJ',
        ...params
      };

      const response = await axios.get(`${this.baseUrl}/CompanySnapshot.aspx`, {
        params: searchParams,
        timeout: 30000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });

      return this.parseCarrierSearchResults(response.data);
    } catch (error) {
      logger.error('DOT carrier search error:', error);
      throw error;
    }
  }

  parseCarrierSearchResults(html) {
    const $ = cheerio.load(html);
    const carriers = [];

    $('.carrier-snapshot').each((index, element) => {
      try {
        const carrier = this.extractCarrierData($, element);
        if (carrier && this.isValidCarrier(carrier)) {
          carriers.push(carrier);
        }
      } catch (error) {
        logger.warn('Error parsing carrier data:', error);
      }
    });

    return carriers;
  }

  extractCarrierData($, element) {
    const $el = $(element);
    
    return {
      name: $el.find('.legal-name').text().trim(),
      legalName: $el.find('.dba-name').text().trim(),
      usdotNumber: $el.find('.usdot-number').text().trim(),
      mcNumber: $el.find('.mc-number').text().trim(),
      address: this.extractAddress($el),
      phone: $el.find('.phone').text().trim(),
      powerUnits: parseInt($el.find('.power-units').text().trim()) || 0,
      drivers: parseInt($el.find('.drivers').text().trim()) || 0,
      carrierOperation: $el.find('.carrier-operation').text().trim(),
      cargoCarried: $el.find('.cargo-carried').text().trim(),
      operatingStatus: $el.find('.operating-status').text().trim(),
      outOfServiceDate: $el.find('.oos-date').text().trim(),
      safetyRating: $el.find('.safety-rating').text().trim(),
      reviewDate: $el.find('.review-date').text().trim()
    };
  }

  extractAddress($el) {
    const addressParts = $el.find('.carrier-address').text().split(',').map(s => s.trim());
    
    if (addressParts.length >= 3) {
      const stateZip = addressParts[addressParts.length - 1].split(' ');
      const state = stateZip[0];
      const zipCode = stateZip.slice(1).join(' ');
      
      return {
        street: addressParts.slice(0, -2).join(', '),
        city: addressParts[addressParts.length - 2],
        state,
        zipCode
      };
    }
    
    return null;
  }

  isValidCarrier(carrier) {
    return (
      carrier.name &&
      carrier.usdotNumber &&
      carrier.address &&
      carrier.powerUnits >= 5 && // Minimum fleet size
      ['PA', 'NJ'].includes(carrier.address.state) &&
      carrier.operatingStatus === 'ACTIVE'
    );
  }

  async processCarriers(carriers) {
    const results = {
      processed: 0,
      created: 0,
      updated: 0,
      errors: 0
    };

    for (const carrierData of carriers) {
      try {
        await this.processCarrier(carrierData);
        results.processed++;
      } catch (error) {
        logger.error('Error processing carrier:', error);
        results.errors++;
      }
    }

    return results;
  }

  async processCarrier(carrierData) {
    const dataSourceId = await this.getDataSourceId();
    
    // Check if company already exists
    let company = await Company.findByExternalId(carrierData.usdotNumber, dataSourceId);
    
    const companyData = this.mapCarrierToCompany(carrierData);
    
    if (company) {
      // Update existing company
      company = await Company.update(company.id, companyData);
      logger.info(`Updated existing carrier: ${carrierData.name}`);
    } else {
      // Create new company
      company = await Company.create(companyData);
      
      // Link to data source
      await this.linkCompanyToDataSource(company.id, carrierData.usdotNumber, dataSourceId);
      logger.info(`Created new carrier: ${carrierData.name}`);
    }

    // Calculate and update fuel fit score
    const fuelScore = await calculateFuelFitScore(company);
    await Company.updateFuelFitScore(company.id, fuelScore);

    return company;
  }

  mapCarrierToCompany(carrierData) {
    const { address } = carrierData;
    const coordinates = this.estimateCoordinates(address);
    
    return {
      name: carrierData.name,
      legal_name: carrierData.legalName || carrierData.name,
      usdot_number: carrierData.usdotNumber,
      phone: carrierData.phone,
      street_address: address?.street,
      city: address?.city,
      state: address?.state,
      zip_code: address?.zipCode,
      latitude: coordinates?.lat,
      longitude: coordinates?.lng,
      industry_id: 1, // Transportation & Trucking
      industry_classification: 'Transportation & Trucking',
      fleet_size: carrierData.powerUnits,
      employee_count_range: this.estimateEmployeeRange(carrierData.drivers),
      estimated_monthly_gallons: this.estimateMonthlyFuelUsage(carrierData.powerUnits),
      in_delivery_area: isInDeliveryArea(coordinates?.lat, coordinates?.lng),
      distance_from_hub_miles: this.calculateDistanceFromHub(coordinates?.lat, coordinates?.lng),
      lead_status: 'discovered',
      created_by: 'system'
    };
  }

  estimateCoordinates(address) {
    // In production, use a geocoding service like Google Maps API
    // For now, return approximate coordinates for PA/NJ
    const stateCoords = {
      PA: { lat: 40.2732, lng: -76.8755 },
      NJ: { lat: 40.2206, lng: -74.7563 }
    };
    
    return stateCoords[address?.state] || null;
  }

  estimateEmployeeRange(driverCount) {
    if (driverCount <= 10) return '1-10';
    if (driverCount <= 50) return '11-50';
    if (driverCount <= 200) return '51-200';
    if (driverCount <= 500) return '201-500';
    return '500+';
  }

  estimateMonthlyFuelUsage(powerUnits) {
    // Estimate based on industry averages
    // Average truck uses ~6 gallons per 100 miles, drives ~10,000 miles/month
    const milesPerMonth = 10000;
    const gallonsPerMile = 0.06;
    return Math.round(powerUnits * milesPerMonth * gallonsPerMile);
  }

  calculateDistanceFromHub(lat, lng) {
    // Fox Fuel hub coordinates (approximate Philadelphia area)
    const hubLat = 39.9526;
    const hubLng = -75.1652;
    
    if (!lat || !lng) return null;
    
    // Simple distance calculation (in production, use proper geospatial functions)
    const deltaLat = lat - hubLat;
    const deltaLng = lng - hubLng;
    const distance = Math.sqrt(deltaLat * deltaLat + deltaLng * deltaLng) * 69; // Rough miles conversion
    
    return Math.round(distance * 100) / 100;
  }

  async getDataSourceId() {
    const cacheKey = 'data_source:dot';
    let dataSourceId = await cache.get(cacheKey);
    
    if (!dataSourceId) {
      // Query database for DOT data source ID
      const { query } = require('../../database/connection');
      const result = await query('SELECT id FROM data_sources WHERE name = $1', ['USDOT Carrier Database']);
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
      [companyId, dataSourceId, externalId, 0.95]
    );
  }

  async runFullIngestion() {
    try {
      logger.info('Starting DOT full ingestion');
      
      const states = ['PA', 'NJ'];
      let totalProcessed = 0;
      
      for (const state of states) {
        logger.info(`Processing carriers for state: ${state}`);
        
        const carriers = await this.searchCarriers({ state });
        const results = await this.processCarriers(carriers);
        
        totalProcessed += results.processed;
        logger.info(`State ${state} results:`, results);
      }
      
      logger.info(`DOT ingestion completed. Total processed: ${totalProcessed}`);
      return { success: true, totalProcessed };
    } catch (error) {
      logger.error('DOT full ingestion failed:', error);
      throw error;
    }
  }
}

module.exports = DOTIngestionService;