const { query, transaction } = require('../database/connection');
const logger = require('../utils/logger');

class Company {
  static async create(companyData) {
    const {
      name, legal_name, duns_number, ein, usdot_number, faa_identifier,
      website, phone, email, street_address, city, state, zip_code,
      county, latitude, longitude, industry_id, industry_classification,
      employee_count_range, annual_revenue_range, year_established,
      fleet_size, equipment_count, facility_size_sqft, backup_generator_kw,
      estimated_monthly_gallons, in_delivery_area, distance_from_hub_miles,
      created_by
    } = companyData;

    const sql = `
      INSERT INTO companies (
        name, legal_name, duns_number, ein, usdot_number, faa_identifier,
        website, phone, email, street_address, city, state, zip_code,
        county, latitude, longitude, geom, industry_id, industry_classification,
        employee_count_range, annual_revenue_range, year_established,
        fleet_size, equipment_count, facility_size_sqft, backup_generator_kw,
        estimated_monthly_gallons, in_delivery_area, distance_from_hub_miles,
        created_by
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
        ST_SetSRID(ST_MakePoint($16, $15), 4326), $17, $18, $19, $20, $21,
        $22, $23, $24, $25, $26, $27, $28, $29
      ) RETURNING *
    `;

    const values = [
      name, legal_name, duns_number, ein, usdot_number, faa_identifier,
      website, phone, email, street_address, city, state, zip_code,
      county, latitude, longitude, industry_id, industry_classification,
      employee_count_range, annual_revenue_range, year_established,
      fleet_size, equipment_count, facility_size_sqft, backup_generator_kw,
      estimated_monthly_gallons, in_delivery_area, distance_from_hub_miles,
      created_by
    ];

    try {
      const result = await query(sql, values);
      return result.rows[0];
    } catch (error) {
      logger.error('Error creating company:', error);
      throw error;
    }
  }

  static async findById(id) {
    const sql = `
      SELECT c.*, i.name as industry_name, i.category as industry_category
      FROM companies c
      LEFT JOIN industries i ON c.industry_id = i.id
      WHERE c.id = $1
    `;
    
    try {
      const result = await query(sql, [id]);
      return result.rows[0] || null;
    } catch (error) {
      logger.error('Error finding company by ID:', error);
      throw error;
    }
  }

  static async findAll(filters = {}) {
    let sql = `
      SELECT c.*, i.name as industry_name, i.category as industry_category,
             COUNT(ct.id) as contact_count
      FROM companies c
      LEFT JOIN industries i ON c.industry_id = i.id
      LEFT JOIN contacts ct ON c.id = ct.company_id AND ct.opted_out = false
    `;
    
    const conditions = [];
    const values = [];
    let valueIndex = 1;

    // Apply filters
    if (filters.industry_id) {
      conditions.push(`c.industry_id = $${valueIndex++}`);
      values.push(filters.industry_id);
    }

    if (filters.state) {
      conditions.push(`c.state = $${valueIndex++}`);
      values.push(filters.state);
    }

    if (filters.in_delivery_area !== undefined) {
      conditions.push(`c.in_delivery_area = $${valueIndex++}`);
      values.push(filters.in_delivery_area);
    }

    if (filters.lead_status) {
      conditions.push(`c.lead_status = $${valueIndex++}`);
      values.push(filters.lead_status);
    }

    if (filters.min_fuel_score) {
      conditions.push(`c.fuel_fit_score >= $${valueIndex++}`);
      values.push(filters.min_fuel_score);
    }

    if (filters.search) {
      conditions.push(`(c.name ILIKE $${valueIndex} OR c.legal_name ILIKE $${valueIndex})`);
      values.push(`%${filters.search}%`);
      valueIndex++;
    }

    if (conditions.length > 0) {
      sql += ' WHERE ' + conditions.join(' AND ');
    }

    sql += ' GROUP BY c.id, i.id';

    // Sorting
    const sortBy = filters.sort_by || 'fuel_fit_score';
    const sortOrder = filters.sort_order || 'DESC';
    sql += ` ORDER BY c.${sortBy} ${sortOrder}`;

    // Pagination
    const limit = parseInt(filters.limit) || 50;
    const offset = parseInt(filters.offset) || 0;
    sql += ` LIMIT $${valueIndex++} OFFSET $${valueIndex}`;
    values.push(limit, offset);

    try {
      const result = await query(sql, values);
      return result.rows;
    } catch (error) {
      logger.error('Error finding companies:', error);
      throw error;
    }
  }

  static async update(id, updateData) {
    const fields = [];
    const values = [];
    let valueIndex = 1;

    // Build dynamic update query
    Object.keys(updateData).forEach(key => {
      if (updateData[key] !== undefined && key !== 'id') {
        fields.push(`${key} = $${valueIndex++}`);
        values.push(updateData[key]);
      }
    });

    if (fields.length === 0) {
      throw new Error('No fields to update');
    }

    fields.push(`updated_at = NOW()`);
    values.push(id);

    const sql = `
      UPDATE companies 
      SET ${fields.join(', ')}
      WHERE id = $${valueIndex}
      RETURNING *
    `;

    try {
      const result = await query(sql, values);
      return result.rows[0];
    } catch (error) {
      logger.error('Error updating company:', error);
      throw error;
    }
  }

  static async delete(id) {
    const sql = 'DELETE FROM companies WHERE id = $1 RETURNING *';
    
    try {
      const result = await query(sql, [id]);
      return result.rows[0];
    } catch (error) {
      logger.error('Error deleting company:', error);
      throw error;
    }
  }

  static async findByExternalId(externalId, dataSourceId) {
    const sql = `
      SELECT c.* FROM companies c
      JOIN company_data_sources cds ON c.id = cds.company_id
      WHERE cds.external_id = $1 AND cds.data_source_id = $2
    `;
    
    try {
      const result = await query(sql, [externalId, dataSourceId]);
      return result.rows[0] || null;
    } catch (error) {
      logger.error('Error finding company by external ID:', error);
      throw error;
    }
  }

  static async updateFuelFitScore(id, score) {
    const sql = `
      UPDATE companies 
      SET fuel_fit_score = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `;
    
    try {
      const result = await query(sql, [score, id]);
      return result.rows[0];
    } catch (error) {
      logger.error('Error updating fuel fit score:', error);
      throw error;
    }
  }

  static async findInDeliveryArea() {
    const sql = `
      SELECT c.*, i.name as industry_name 
      FROM companies c
      LEFT JOIN industries i ON c.industry_id = i.id
      WHERE c.in_delivery_area = true
      ORDER BY c.fuel_fit_score DESC
    `;
    
    try {
      const result = await query(sql);
      return result.rows;
    } catch (error) {
      logger.error('Error finding companies in delivery area:', error);
      throw error;
    }
  }

  static async getStatistics() {
    const sql = `
      SELECT 
        COUNT(*) as total_companies,
        COUNT(*) FILTER (WHERE in_delivery_area = true) as in_delivery_area,
        COUNT(*) FILTER (WHERE lead_status = 'qualified') as qualified_leads,
        COUNT(*) FILTER (WHERE lead_status = 'contacted') as contacted_leads,
        COUNT(*) FILTER (WHERE lead_status = 'converted') as converted_leads,
        AVG(fuel_fit_score) as avg_fuel_score,
        SUM(estimated_monthly_gallons) as total_estimated_gallons
      FROM companies
    `;
    
    try {
      const result = await query(sql);
      return result.rows[0];
    } catch (error) {
      logger.error('Error getting company statistics:', error);
      throw error;
    }
  }
}

module.exports = Company;