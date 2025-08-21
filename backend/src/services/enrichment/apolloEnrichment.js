const axios = require('axios');
const Contact = require('../../models/Contact');
const { cache } = require('../../database/redis');
const logger = require('../../utils/logger');

class ApolloEnrichmentService {
  constructor() {
    this.apiKey = process.env.APOLLO_API_KEY;
    this.baseUrl = 'https://api.apollo.io/v1';
    this.rateLimit = 10000; // requests per hour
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
      throw new Error(`Apollo rate limit exceeded. Wait ${Math.ceil(waitTime / 1000)} seconds`);
    }

    this.requestCount++;
  }

  async searchPeople(company) {
    try {
      await this.checkRateLimit();

      const searchCriteria = {
        q_organization_name: company.name,
        page: 1,
        per_page: 25,
        person_titles: [
          'Fleet Manager',
          'Operations Director',
          'Procurement Manager',
          'Facilities Director',
          'Plant Manager',
          'General Manager',
          'Vice President',
          'Director',
          'Manager',
          'Purchasing',
          'Logistics'
        ]
      };

      if (company.website) {
        searchCriteria.q_organization_domain = this.extractDomain(company.website);
      }

      const response = await axios.post(`${this.baseUrl}/mixed_people/search`, searchCriteria, {
        headers: {
          'Cache-Control': 'no-cache',
          'Content-Type': 'application/json',
          'X-Api-Key': this.apiKey
        },
        timeout: 30000
      });

      return this.processPeopleResults(response.data, company);
    } catch (error) {
      logger.error('Apollo people search error:', error);
      throw error;
    }
  }

  extractDomain(website) {
    try {
      const url = new URL(website.startsWith('http') ? website : `https://${website}`);
      return url.hostname.replace('www.', '');
    } catch {
      return website.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
    }
  }

  processPeopleResults(data, company) {
    const contacts = [];
    
    if (data.people && Array.isArray(data.people)) {
      for (const person of data.people) {
        const contact = this.mapPersonToContact(person, company);
        if (contact && this.isRelevantContact(contact)) {
          contacts.push(contact);
        }
      }
    }

    return contacts;
  }

  mapPersonToContact(person, company) {
    return {
      company_id: company.id,
      first_name: person.first_name,
      last_name: person.last_name,
      full_name: `${person.first_name} ${person.last_name}`.trim(),
      title: person.title,
      department: person.departments?.[0],
      email: person.email,
      phone: person.phone_numbers?.[0]?.sanitized_number,
      linkedin_url: person.linkedin_url,
      is_decision_maker: this.isDecisionMaker(person.title),
      decision_influence_level: this.getInfluenceLevel(person.title, person.seniority),
      purchasing_authority: this.hasPurchasingAuthority(person.title, person.departments),
      preferred_contact_method: person.email ? 'email' : 'linkedin',
      created_by: 'apollo_enrichment'
    };
  }

  isRelevantContact(contact) {
    if (!contact.title) return false;

    const relevantTitles = [
      'fleet', 'operations', 'procurement', 'purchasing', 'facilities',
      'plant', 'general manager', 'director', 'manager', 'logistics',
      'maintenance', 'transportation', 'fuel', 'energy'
    ];

    const title = contact.title.toLowerCase();
    return relevantTitles.some(keyword => title.includes(keyword));
  }

  isDecisionMaker(title) {
    if (!title) return false;

    const decisionMakerKeywords = [
      'director', 'manager', 'vp', 'vice president', 'president',
      'ceo', 'coo', 'cfo', 'head of', 'chief', 'owner'
    ];

    const titleLower = title.toLowerCase();
    return decisionMakerKeywords.some(keyword => titleLower.includes(keyword));
  }

  getInfluenceLevel(title, seniority) {
    if (!title) return 1;

    const titleLower = title.toLowerCase();
    
    if (titleLower.includes('ceo') || titleLower.includes('president') || titleLower.includes('owner')) {
      return 5;
    }
    if (titleLower.includes('vp') || titleLower.includes('vice president') || titleLower.includes('director')) {
      return 4;
    }
    if (titleLower.includes('manager') || titleLower.includes('head of')) {
      return 3;
    }
    if (titleLower.includes('supervisor') || titleLower.includes('lead')) {
      return 2;
    }
    
    return 1;
  }

  hasPurchasingAuthority(title, departments) {
    if (!title) return false;

    const titleLower = title.toLowerCase();
    const purchasingKeywords = [
      'procurement', 'purchasing', 'buyer', 'sourcing', 'vendor',
      'facilities', 'operations', 'fleet', 'director', 'manager'
    ];

    const hasTitleAuthority = purchasingKeywords.some(keyword => titleLower.includes(keyword));

    if (departments && Array.isArray(departments)) {
      const relevantDepts = ['procurement', 'purchasing', 'operations', 'facilities'];
      const hasRelevantDept = departments.some(dept => 
        relevantDepts.some(keyword => dept.toLowerCase().includes(keyword))
      );
      return hasTitleAuthority || hasRelevantDept;
    }

    return hasTitleAuthority;
  }

  async enrichCompany(company) {
    try {
      logger.info(`Enriching company with Apollo: ${company.name}`);

      // Check cache first
      const cacheKey = `apollo_enrichment:${company.id}`;
      let cachedContacts = await cache.get(cacheKey);

      if (cachedContacts) {
        logger.info(`Using cached Apollo data for company: ${company.name}`);
        return cachedContacts;
      }

      // Search for people at the company
      const contacts = await this.searchPeople(company);

      // Save contacts to database
      const savedContacts = [];
      for (const contactData of contacts) {
        try {
          const existingContact = await this.findExistingContact(contactData);
          
          if (existingContact) {
            // Update existing contact
            const updatedContact = await Contact.update(existingContact.id, contactData);
            savedContacts.push(updatedContact);
          } else {
            // Create new contact
            const newContact = await Contact.create(contactData);
            savedContacts.push(newContact);
          }
        } catch (error) {
          logger.warn(`Error saving contact for ${company.name}:`, error);
        }
      }

      // Cache results for 24 hours
      await cache.set(cacheKey, savedContacts, 86400);

      logger.info(`Apollo enrichment completed for ${company.name}: ${savedContacts.length} contacts found`);
      return savedContacts;

    } catch (error) {
      logger.error(`Apollo enrichment failed for company ${company.name}:`, error);
      throw error;
    }
  }

  async findExistingContact(contactData) {
    if (!contactData.email) return null;

    const { query } = require('../../database/connection');
    const result = await query(
      'SELECT * FROM contacts WHERE company_id = $1 AND email = $2',
      [contactData.company_id, contactData.email]
    );

    return result.rows[0] || null;
  }

  async enrichCompanyByDomain(domain) {
    try {
      await this.checkRateLimit();

      const response = await axios.get(`${this.baseUrl}/organizations/enrich`, {
        params: { domain },
        headers: {
          'Cache-Control': 'no-cache',
          'X-Api-Key': this.apiKey
        },
        timeout: 30000
      });

      return this.processCompanyEnrichment(response.data);
    } catch (error) {
      logger.error('Apollo company enrichment error:', error);
      throw error;
    }
  }

  processCompanyEnrichment(data) {
    if (!data.organization) return null;

    const org = data.organization;
    return {
      website: org.website_url,
      phone: org.phone,
      employee_count_range: this.mapEmployeeCount(org.estimated_num_employees),
      annual_revenue_range: this.mapRevenue(org.annual_revenue),
      year_established: org.founded_year,
      industry_classification: org.industry,
      linkedin_url: org.linkedin_url,
      facebook_url: org.facebook_url,
      twitter_url: org.twitter_url
    };
  }

  mapEmployeeCount(count) {
    if (!count) return null;
    
    if (count <= 10) return '1-10';
    if (count <= 50) return '11-50';
    if (count <= 200) return '51-200';
    if (count <= 500) return '201-500';
    if (count <= 1000) return '501-1000';
    return '1000+';
  }

  mapRevenue(revenue) {
    if (!revenue) return null;
    
    if (revenue < 1000000) return '<$1M';
    if (revenue < 5000000) return '$1M-$5M';
    if (revenue < 10000000) return '$5M-$10M';
    if (revenue < 50000000) return '$10M-$50M';
    if (revenue < 100000000) return '$50M-$100M';
    return '$100M+';
  }

  async bulkEnrichCompanies(companies) {
    const results = {
      processed: 0,
      enriched: 0,
      errors: 0,
      totalContacts: 0
    };

    for (const company of companies) {
      try {
        const contacts = await this.enrichCompany(company);
        results.processed++;
        
        if (contacts && contacts.length > 0) {
          results.enriched++;
          results.totalContacts += contacts.length;
        }

        // Rate limiting delay
        await new Promise(resolve => setTimeout(resolve, 100));
      } catch (error) {
        logger.error(`Error enriching company ${company.name}:`, error);
        results.errors++;
      }
    }

    return results;
  }
}

module.exports = ApolloEnrichmentService;