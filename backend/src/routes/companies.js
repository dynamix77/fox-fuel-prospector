const express = require('express');
const { body, validationResult, query } = require('express-validator');
const Company = require('../models/Company');
const { authenticateToken } = require('../middleware/auth');
const { cache } = require('../database/redis');
const logger = require('../utils/logger');

const router = express.Router();

// Validation middleware
const validateCompany = [
  body('name').notEmpty().withMessage('Company name is required'),
  body('email').optional().isEmail().withMessage('Invalid email format'),
  body('latitude').optional().isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude'),
  body('longitude').optional().isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude'),
];

const validateFilters = [
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('offset').optional().isInt({ min: 0 }).withMessage('Offset must be non-negative'),
  query('sort_by').optional().isIn(['name', 'fuel_fit_score', 'created_at', 'distance_from_hub_miles']).withMessage('Invalid sort field'),
  query('sort_order').optional().isIn(['ASC', 'DESC']).withMessage('Sort order must be ASC or DESC'),
];

// GET /api/companies - List companies with filtering
router.get('/', authenticateToken, validateFilters, async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const filters = {
      industry_id: req.query.industry_id,
      state: req.query.state,
      in_delivery_area: req.query.in_delivery_area === 'true',
      lead_status: req.query.lead_status,
      min_fuel_score: req.query.min_fuel_score ? parseFloat(req.query.min_fuel_score) : undefined,
      search: req.query.search,
      sort_by: req.query.sort_by || 'fuel_fit_score',
      sort_order: req.query.sort_order || 'DESC',
      limit: parseInt(req.query.limit) || 50,
      offset: parseInt(req.query.offset) || 0
    };

    // Create cache key based on filters
    const cacheKey = `companies:${JSON.stringify(filters)}`;
    let companies = await cache.get(cacheKey);

    if (!companies) {
      companies = await Company.findAll(filters);
      await cache.set(cacheKey, companies, 300); // Cache for 5 minutes
    }

    res.json({
      success: true,
      data: companies,
      pagination: {
        limit: filters.limit,
        offset: filters.offset,
        total: companies.length
      }
    });
  } catch (error) {
    logger.error('Error fetching companies:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error' 
    });
  }
});

// GET /api/companies/:id - Get single company
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    
    const cacheKey = `company:${id}`;
    let company = await cache.get(cacheKey);

    if (!company) {
      company = await Company.findById(id);
      if (company) {
        await cache.set(cacheKey, company, 3600); // Cache for 1 hour
      }
    }

    if (!company) {
      return res.status(404).json({ 
        success: false, 
        error: 'Company not found' 
      });
    }

    res.json({
      success: true,
      data: company
    });
  } catch (error) {
    logger.error('Error fetching company:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error' 
    });
  }
});

// POST /api/companies - Create new company
router.post('/', authenticateToken, validateCompany, async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const companyData = {
      ...req.body,
      created_by: req.user.id
    };

    const company = await Company.create(companyData);

    // Invalidate relevant caches
    await cache.del('companies:*');

    res.status(201).json({
      success: true,
      data: company,
      message: 'Company created successfully'
    });
  } catch (error) {
    logger.error('Error creating company:', error);
    
    if (error.code === '23505') { // Unique constraint violation
      return res.status(409).json({ 
        success: false, 
        error: 'Company with this identifier already exists' 
      });
    }

    res.status(500).json({ 
      success: false, 
      error: 'Internal server error' 
    });
  }
});

// PUT /api/companies/:id - Update company
router.put('/:id', authenticateToken, validateCompany, async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const updateData = {
      ...req.body,
      updated_by: req.user.id
    };

    const company = await Company.update(id, updateData);

    if (!company) {
      return res.status(404).json({ 
        success: false, 
        error: 'Company not found' 
      });
    }

    // Invalidate caches
    await cache.del(`company:${id}`);
    await cache.del('companies:*');

    res.json({
      success: true,
      data: company,
      message: 'Company updated successfully'
    });
  } catch (error) {
    logger.error('Error updating company:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error' 
    });
  }
});

// DELETE /api/companies/:id - Delete company
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const company = await Company.delete(id);

    if (!company) {
      return res.status(404).json({ 
        success: false, 
        error: 'Company not found' 
      });
    }

    // Invalidate caches
    await cache.del(`company:${id}`);
    await cache.del('companies:*');

    res.json({
      success: true,
      message: 'Company deleted successfully'
    });
  } catch (error) {
    logger.error('Error deleting company:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error' 
    });
  }
});

// GET /api/companies/stats/overview - Get company statistics
router.get('/stats/overview', authenticateToken, async (req, res) => {
  try {
    const cacheKey = 'company_stats';
    let stats = await cache.get(cacheKey);

    if (!stats) {
      stats = await Company.getStatistics();
      await cache.set(cacheKey, stats, 900); // Cache for 15 minutes
    }

    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    logger.error('Error fetching company statistics:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error' 
    });
  }
});

// PUT /api/companies/:id/fuel-score - Update fuel fit score
router.put('/:id/fuel-score', authenticateToken, [
  body('score').isFloat({ min: 0, max: 100 }).withMessage('Score must be between 0 and 100')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { score } = req.body;

    const company = await Company.updateFuelFitScore(id, score);

    if (!company) {
      return res.status(404).json({ 
        success: false, 
        error: 'Company not found' 
      });
    }

    // Invalidate caches
    await cache.del(`company:${id}`);
    await cache.del('companies:*');

    res.json({
      success: true,
      data: company,
      message: 'Fuel fit score updated successfully'
    });
  } catch (error) {
    logger.error('Error updating fuel fit score:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Internal server error' 
    });
  }
});

module.exports = router;