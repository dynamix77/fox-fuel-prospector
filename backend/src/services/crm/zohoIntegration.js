const axios = require('axios');
const Company = require('../../models/Company');
const Contact = require('../../models/Contact');
const { cache } = require('../../database/redis');
const logger = require('../../utils/logger');

class ZohoIntegrationService {
  constructor() {
    this.clientId = process.env.ZOHO_CLIENT_ID;
    this.clientSecret = process.env.ZOHO_CLIENT_SECRET;
    this.refreshToken = process.env.ZOHO_REFRESH_TOKEN;
    this.apiDomain = process.env.ZOHO_API_DOMAIN || 'https://www.zohoapis.com';
    this.accessToken = null;
    this.tokenExpiry = null;
  }

  async getAccessToken() {
    const now = Date.now();
    
    // Check if we have a valid cached token
    if (this.accessToken && this.tokenExpiry && now < this.tokenExpiry) {
      return this.accessToken;
    }

    // Check cache for token
    const cachedToken = await cache.get('zoho_access_token');
    if (cachedToken && cachedToken.expiry > now) {
      this.accessToken = cachedToken.token;
      this.tokenExpiry = cachedToken.expiry;
      return this.accessToken;
    }

    // Refresh token
    try {
      const response = await axios.post('https://accounts.zoho.com/oauth/v2/token', null, {
        params: {
          refresh_token: this.refreshToken,
          client_id: this.clientId,
          client_secret: this.clientSecret,
          grant_type: 'refresh_token'
        }
      });

      this.accessToken = response.data.access_token;
      this.tokenExpiry = now + (response.data.expires_in * 1000) - 60000; // 1 minute buffer

      // Cache the token
      await cache.set('zoho_access_token', {
        token: this.accessToken,
        expiry: this.tokenExpiry
      }, response.data.expires_in - 60);

      logger.info('Zoho access token refreshed successfully');
      return this.accessToken;

    } catch (error) {
      logger.error('Error refreshing Zoho access token:', error);
      throw new Error('Failed to authenticate with Zoho CRM');
    }
  }

  async makeApiCall(method, endpoint, data = null) {
    const token = await this.getAccessToken();
    
    const config = {
      method,
      url: `${this.apiDomain}/crm/v2/${endpoint}`,
      headers: {
        'Authorization': `Zoho-oauthtoken ${token}`,
        'Content-Type': 'application/json'
      }
    };

    if (data) {
      config.data = data;
    }

    try {
      const response = await axios(config);
      return response.data;
    } catch (error) {
      logger.error(`Zoho API call failed (${method} ${endpoint}):`, error.response?.data || error.message);
      throw error;
    }
  }

  async syncCompanyToZoho(company) {
    try {
      logger.info(`Syncing company to Zoho: ${company.name}`);

      // Check if account already exists in Zoho
      let zohoAccount = null;
      if (company.zoho_account_id) {
        zohoAccount = await this.getZohoAccount(company.zoho_account_id);
      }

      // If not found, search by name or website
      if (!zohoAccount) {
        zohoAccount = await this.searchZohoAccount(company);
      }

      const accountData = this.mapCompanyToZohoAccount(company);

      if (zohoAccount) {
        // Update existing account
        const updateResponse = await this.makeApiCall(
          'PUT',
          `Accounts/${zohoAccount.id}`,
          { data: [accountData] }
        );

        if (updateResponse.data?.[0]?.status === 'success') {
          await Company.update(company.id, {
            zoho_account_id: zohoAccount.id,
            last_zoho_sync: new Date()
          });
          
          logger.info(`Updated Zoho account for company: ${company.name}`);
          return { action: 'updated', zohoId: zohoAccount.id };
        }
      } else {
        // Create new account
        const createResponse = await this.makeApiCall(
          'POST',
          'Accounts',
          { data: [accountData] }
        );

        if (createResponse.data?.[0]?.status === 'success') {
          const zohoId = createResponse.data[0].details.id;
          
          await Company.update(company.id, {
            zoho_account_id: zohoId,
            last_zoho_sync: new Date()
          });

          logger.info(`Created new Zoho account for company: ${company.name}`);
          return { action: 'created', zohoId };
        }
      }

      throw new Error('Zoho sync failed - no success status returned');

    } catch (error) {
      logger.error(`Error syncing company ${company.name} to Zoho:`, error);
      throw error;
    }
  }

  async syncContactToZoho(contact, company) {
    try {
      logger.info(`Syncing contact to Zoho: ${contact.full_name}`);

      // Ensure company is synced first
      if (!company.zoho_account_id) {
        await this.syncCompanyToZoho(company);
        // Refresh company data
        company = await Company.findById(company.id);
      }

      // Check if contact already exists in Zoho
      let zohoContact = null;
      if (contact.zoho_contact_id) {
        zohoContact = await this.getZohoContact(contact.zoho_contact_id);
      }

      // If not found, search by email
      if (!zohoContact && contact.email) {
        zohoContact = await this.searchZohoContact(contact.email);
      }

      const contactData = this.mapContactToZohoContact(contact, company);

      if (zohoContact) {
        // Update existing contact
        const updateResponse = await this.makeApiCall(
          'PUT',
          `Contacts/${zohoContact.id}`,
          { data: [contactData] }
        );

        if (updateResponse.data?.[0]?.status === 'success') {
          await Contact.update(contact.id, {
            zoho_contact_id: zohoContact.id,
            last_zoho_sync: new Date()
          });

          logger.info(`Updated Zoho contact: ${contact.full_name}`);
          return { action: 'updated', zohoId: zohoContact.id };
        }
      } else {
        // Create new contact
        const createResponse = await this.makeApiCall(
          'POST',
          'Contacts',
          { data: [contactData] }
        );

        if (createResponse.data?.[0]?.status === 'success') {
          const zohoId = createResponse.data[0].details.id;
          
          await Contact.update(contact.id, {
            zoho_contact_id: zohoId,
            last_zoho_sync: new Date()
          });

          logger.info(`Created new Zoho contact: ${contact.full_name}`);
          return { action: 'created', zohoId };
        }
      }

      throw new Error('Zoho contact sync failed - no success status returned');

    } catch (error) {
      logger.error(`Error syncing contact ${contact.full_name} to Zoho:`, error);
      throw error;
    }
  }

  mapCompanyToZohoAccount(company) {
    return {
      Account_Name: company.name,
      Website: company.website,
      Phone: company.phone,
      Billing_Street: company.street_address,
      Billing_City: company.city,
      Billing_State: company.state,
      Billing_Code: company.zip_code,
      Industry: company.industry_classification,
      Employees: this.mapEmployeeCount(company.employee_count_range),
      Annual_Revenue: this.mapRevenue(company.annual_revenue_range),
      Description: this.buildCompanyDescription(company),
      
      // Custom fields for Fox Fuel
      Fox_Fuel_ID: company.id,
      Fuel_Fit_Score: company.fuel_fit_score,
      Fleet_Size: company.fleet_size,
      Estimated_Monthly_Gallons: company.estimated_monthly_gallons,
      In_Delivery_Area: company.in_delivery_area,
      Distance_From_Hub: company.distance_from_hub_miles,
      Lead_Status: company.lead_status,
      USDOT_Number: company.usdot_number,
      FAA_Identifier: company.faa_identifier,
      Data_Source: this.getDataSources(company)
    };
  }

  mapContactToZohoContact(contact, company) {
    return {
      First_Name: contact.first_name,
      Last_Name: contact.last_name,
      Email: contact.email,
      Phone: contact.phone,
      Mobile: contact.mobile_phone,
      Title: contact.title,
      Department: contact.department,
      Account_Name: { id: company.zoho_account_id },
      Description: this.buildContactDescription(contact),
      
      // Custom fields
      Fox_Fuel_Contact_ID: contact.id,
      Decision_Maker: contact.is_decision_maker,
      Purchasing_Authority: contact.purchasing_authority,
      Influence_Level: contact.decision_influence_level,
      LinkedIn_URL: contact.linkedin_url,
      Preferred_Contact_Method: contact.preferred_contact_method,
      Best_Contact_Time: contact.best_contact_time
    };
  }

  mapEmployeeCount(range) {
    const mapping = {
      '1-10': 10,
      '11-50': 50,
      '51-200': 200,
      '201-500': 500,
      '501-1000': 1000,
      '1000+': 1000
    };
    return mapping[range] || null;
  }

  mapRevenue(range) {
    const mapping = {
      '<$1M': 1000000,
      '$1M-$5M': 5000000,
      '$5M-$10M': 10000000,
      '$10M-$50M': 50000000,
      '$50M-$100M': 100000000,
      '$100M+': 100000000
    };
    return mapping[range] || null;
  }

  buildCompanyDescription(company) {
    const parts = [];
    
    if (company.fleet_size) {
      parts.push(`Fleet Size: ${company.fleet_size} vehicles`);
    }
    
    if (company.equipment_count) {
      parts.push(`Equipment Count: ${company.equipment_count}`);
    }
    
    if (company.facility_size_sqft) {
      parts.push(`Facility Size: ${company.facility_size_sqft.toLocaleString()} sq ft`);
    }
    
    if (company.backup_generator_kw) {
      parts.push(`Backup Generator: ${company.backup_generator_kw} kW`);
    }

    parts.push(`Discovered via Fox Fuel Prospector`);
    
    return parts.join(' | ');
  }

  buildContactDescription(contact) {
    const parts = [];
    
    if (contact.is_decision_maker) {
      parts.push('Decision Maker');
    }
    
    if (contact.purchasing_authority) {
      parts.push('Purchasing Authority');
    }
    
    if (contact.decision_influence_level) {
      parts.push(`Influence Level: ${contact.decision_influence_level}/5`);
    }

    parts.push('Discovered via Fox Fuel Prospector');
    
    return parts.join(' | ');
  }

  getDataSources(company) {
    // This would need to query the company_data_sources table
    return 'Fox Fuel Prospector'; // Simplified for now
  }

  async getZohoAccount(accountId) {
    try {
      const response = await this.makeApiCall('GET', `Accounts/${accountId}`);
      return response.data?.[0] || null;
    } catch (error) {
      if (error.response?.status === 404) {
        return null;
      }
      throw error;
    }
  }

  async getZohoContact(contactId) {
    try {
      const response = await this.makeApiCall('GET', `Contacts/${contactId}`);
      return response.data?.[0] || null;
    } catch (error) {
      if (error.response?.status === 404) {
        return null;
      }
      throw error;
    }
  }

  async searchZohoAccount(company) {
    try {
      // Search by name first
      let response = await this.makeApiCall('GET', `Accounts/search?criteria=(Account_Name:equals:${encodeURIComponent(company.name)})`);
      
      if (response.data && response.data.length > 0) {
        return response.data[0];
      }

      // Search by website if available
      if (company.website) {
        response = await this.makeApiCall('GET', `Accounts/search?criteria=(Website:equals:${encodeURIComponent(company.website)})`);
        
        if (response.data && response.data.length > 0) {
          return response.data[0];
        }
      }

      return null;
    } catch (error) {
      logger.warn('Error searching Zoho accounts:', error);
      return null;
    }
  }

  async searchZohoContact(email) {
    try {
      const response = await this.makeApiCall('GET', `Contacts/search?criteria=(Email:equals:${encodeURIComponent(email)})`);
      return response.data?.[0] || null;
    } catch (error) {
      logger.warn('Error searching Zoho contacts:', error);
      return null;
    }
  }

  async bulkSyncCompanies(companies) {
    const results = {
      processed: 0,
      created: 0,
      updated: 0,
      errors: 0
    };

    for (const company of companies) {
      try {
        const result = await this.syncCompanyToZoho(company);
        
        if (result.action === 'created') {
          results.created++;
        } else if (result.action === 'updated') {
          results.updated++;
        }
        
        results.processed++;

        // Rate limiting delay
        await new Promise(resolve => setTimeout(resolve, 200));
      } catch (error) {
        logger.error(`Error syncing company ${company.name}:`, error);
        results.errors++;
      }
    }

    return results;
  }

  async bulkSyncContacts(contacts, companies) {
    const results = {
      processed: 0,
      created: 0,
      updated: 0,
      errors: 0
    };

    // Create company lookup map
    const companyMap = new Map();
    companies.forEach(company => {
      companyMap.set(company.id, company);
    });

    for (const contact of contacts) {
      try {
        const company = companyMap.get(contact.company_id);
        if (!company) {
          logger.warn(`Company not found for contact ${contact.id}`);
          results.errors++;
          continue;
        }

        const result = await this.syncContactToZoho(contact, company);
        
        if (result.action === 'created') {
          results.created++;
        } else if (result.action === 'updated') {
          results.updated++;
        }
        
        results.processed++;

        // Rate limiting delay
        await new Promise(resolve => setTimeout(resolve, 200));
      } catch (error) {
        logger.error(`Error syncing contact ${contact.id}:`, error);
        results.errors++;
      }
    }

    return results;
  }

  async getZohoSyncStatus() {
    try {
      const { query } = require('../../database/connection');
      
      const companyStats = await query(`
        SELECT 
          COUNT(*) as total_companies,
          COUNT(*) FILTER (WHERE zoho_account_id IS NOT NULL) as synced_companies,
          COUNT(*) FILTER (WHERE last_zoho_sync > NOW() - INTERVAL '24 hours') as recent_sync
        FROM companies
      `);

      const contactStats = await query(`
        SELECT 
          COUNT(*) as total_contacts,
          COUNT(*) FILTER (WHERE zoho_contact_id IS NOT NULL) as synced_contacts,
          COUNT(*) FILTER (WHERE last_zoho_sync > NOW() - INTERVAL '24 hours') as recent_sync
        FROM contacts
      `);

      return {
        companies: companyStats.rows[0],
        contacts: contactStats.rows[0],
        lastCheck: new Date().toISOString()
      };
    } catch (error) {
      logger.error('Error getting Zoho sync status:', error);
      throw error;
    }
  }
}

module.exports = ZohoIntegrationService;