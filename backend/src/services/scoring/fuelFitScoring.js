const logger = require('../../utils/logger');

class FuelFitScoringService {
  constructor() {
    // Scoring weights (must sum to 1.0)
    this.weights = {
      industryType: 0.25,        // Industry fuel demand multiplier
      fleetSize: 0.20,           // Fleet size indicator
      facilitySize: 0.15,        // Facility size/equipment
      location: 0.15,            // Proximity to delivery hub
      estimatedVolume: 0.15,     // Estimated fuel volume
      decisionMakers: 0.10       // Availability of decision makers
    };

    // Industry scoring multipliers
    this.industryMultipliers = {
      'Transportation & Trucking': 2.5,
      'Construction & Heavy Equipment': 2.0,
      'Utilities & Infrastructure': 2.2,
      'Marine & Rail': 2.3,
      'Waste Management': 2.1,
      'Agriculture': 1.9,
      'Municipal & Government': 1.8,
      'Manufacturing & Industrial': 1.7,
      'Warehousing & Logistics': 1.6,
      'Aviation & Ground Support': 1.5,
      'Data Centers & Tech': 1.4,
      'Healthcare & Education': 1.3
    };

    // Fleet size scoring brackets
    this.fleetSizeBrackets = [
      { min: 0, max: 0, score: 0 },
      { min: 1, max: 4, score: 20 },
      { min: 5, max: 9, score: 40 },
      { min: 10, max: 19, score: 60 },
      { min: 20, max: 49, score: 80 },
      { min: 50, max: Infinity, score: 100 }
    ];

    // Volume scoring brackets (monthly gallons)
    this.volumeBrackets = [
      { min: 0, max: 0, score: 0 },
      { min: 1, max: 999, score: 20 },
      { min: 1000, max: 4999, score: 40 },
      { min: 5000, max: 9999, score: 60 },
      { min: 10000, max: 24999, score: 80 },
      { min: 25000, max: Infinity, score: 100 }
    ];
  }

  async calculateFuelFitScore(company) {
    try {
      const scores = {
        industryType: this.scoreIndustryType(company),
        fleetSize: this.scoreFleetSize(company),
        facilitySize: this.scoreFacilitySize(company),
        location: await this.scoreLocation(company),
        estimatedVolume: this.scoreEstimatedVolume(company),
        decisionMakers: await this.scoreDecisionMakers(company)
      };

      // Calculate weighted total score
      let totalScore = 0;
      for (const [factor, score] of Object.entries(scores)) {
        totalScore += (score * this.weights[factor]);
      }

      // Round to 2 decimal places
      const finalScore = Math.round(totalScore * 100) / 100;

      logger.info(`Fuel Fit Score calculated for ${company.name}:`, {
        companyId: company.id,
        finalScore,
        breakdown: scores
      });

      return {
        score: finalScore,
        breakdown: scores,
        factors: this.weights
      };

    } catch (error) {
      logger.error('Error calculating fuel fit score:', error);
      return {
        score: 0,
        breakdown: {},
        error: error.message
      };
    }
  }

  scoreIndustryType(company) {
    if (!company.industry_classification) return 0;

    const multiplier = this.industryMultipliers[company.industry_classification] || 1.0;
    
    // Convert multiplier to 0-100 scale
    const maxMultiplier = Math.max(...Object.values(this.industryMultipliers));
    const score = (multiplier / maxMultiplier) * 100;

    return Math.round(score);
  }

  scoreFleetSize(company) {
    const fleetSize = company.fleet_size || 0;
    
    for (const bracket of this.fleetSizeBrackets) {
      if (fleetSize >= bracket.min && fleetSize <= bracket.max) {
        return bracket.score;
      }
    }

    return 0;
  }

  scoreFacilitySize(company) {
    let score = 0;

    // Score based on facility size
    if (company.facility_size_sqft) {
      if (company.facility_size_sqft >= 100000) score += 40;
      else if (company.facility_size_sqft >= 50000) score += 30;
      else if (company.facility_size_sqft >= 20000) score += 20;
      else if (company.facility_size_sqft >= 10000) score += 10;
    }

    // Score based on equipment count
    if (company.equipment_count) {
      if (company.equipment_count >= 50) score += 30;
      else if (company.equipment_count >= 20) score += 20;
      else if (company.equipment_count >= 10) score += 15;
      else if (company.equipment_count >= 5) score += 10;
    }

    // Score based on backup generator capacity
    if (company.backup_generator_kw) {
      if (company.backup_generator_kw >= 1000) score += 30;
      else if (company.backup_generator_kw >= 500) score += 20;
      else if (company.backup_generator_kw >= 250) score += 15;
      else if (company.backup_generator_kw >= 100) score += 10;
    }

    return Math.min(score, 100);
  }

  async scoreLocation(company) {
    let score = 0;

    // In delivery area bonus
    if (company.in_delivery_area) {
      score += 50;
    }

    // Distance scoring
    if (company.distance_from_hub_miles !== null) {
      if (company.distance_from_hub_miles <= 25) score += 50;
      else if (company.distance_from_hub_miles <= 50) score += 40;
      else if (company.distance_from_hub_miles <= 75) score += 30;
      else if (company.distance_from_hub_miles <= 100) score += 20;
      else if (company.distance_from_hub_miles <= 150) score += 10;
    }

    return Math.min(score, 100);
  }

  scoreEstimatedVolume(company) {
    const volume = company.estimated_monthly_gallons || 0;
    
    for (const bracket of this.volumeBrackets) {
      if (volume >= bracket.min && volume <= bracket.max) {
        return bracket.score;
      }
    }

    return 0;
  }

  async scoreDecisionMakers(company) {
    try {
      // Query contacts for this company
      const { query } = require('../../database/connection');
      const result = await query(
        `SELECT 
           COUNT(*) as total_contacts,
           COUNT(*) FILTER (WHERE is_decision_maker = true) as decision_makers,
           COUNT(*) FILTER (WHERE purchasing_authority = true) as purchasing_contacts,
           AVG(decision_influence_level) as avg_influence
         FROM contacts 
         WHERE company_id = $1 AND opted_out = false`,
        [company.id]
      );

      const stats = result.rows[0];
      let score = 0;

      // Score based on total contacts found
      if (stats.total_contacts >= 5) score += 30;
      else if (stats.total_contacts >= 3) score += 20;
      else if (stats.total_contacts >= 1) score += 10;

      // Score based on decision makers
      if (stats.decision_makers >= 3) score += 40;
      else if (stats.decision_makers >= 2) score += 30;
      else if (stats.decision_makers >= 1) score += 20;

      // Score based on purchasing authority
      if (stats.purchasing_contacts >= 2) score += 20;
      else if (stats.purchasing_contacts >= 1) score += 10;

      // Score based on average influence level
      const avgInfluence = parseFloat(stats.avg_influence) || 0;
      if (avgInfluence >= 4) score += 10;
      else if (avgInfluence >= 3) score += 5;

      return Math.min(score, 100);

    } catch (error) {
      logger.error('Error scoring decision makers:', error);
      return 0;
    }
  }

  async bulkCalculateScores(companies) {
    const results = {
      processed: 0,
      updated: 0,
      errors: 0,
      avgScore: 0,
      totalScore: 0
    };

    for (const company of companies) {
      try {
        const scoringResult = await this.calculateFuelFitScore(company);
        
        if (scoringResult.score > 0) {
          // Update company with new score
          const Company = require('../../models/Company');
          await Company.updateFuelFitScore(company.id, scoringResult.score);
          
          results.updated++;
          results.totalScore += scoringResult.score;
        }

        results.processed++;

      } catch (error) {
        logger.error(`Error calculating score for company ${company.id}:`, error);
        results.errors++;
      }
    }

    if (results.updated > 0) {
      results.avgScore = Math.round((results.totalScore / results.updated) * 100) / 100;
    }

    return results;
  }

  getScoreInterpretation(score) {
    if (score >= 80) return { level: 'hot', description: 'High-priority lead with excellent fuel potential' };
    if (score >= 60) return { level: 'warm', description: 'Good prospect with solid fuel demand indicators' };
    if (score >= 40) return { level: 'lukewarm', description: 'Moderate potential, requires further qualification' };
    if (score >= 20) return { level: 'cold', description: 'Lower priority, limited fuel demand indicators' };
    return { level: 'very_cold', description: 'Minimal fuel potential, consider deprioritizing' };
  }

  async generateScoreReport(companyId) {
    try {
      const Company = require('../../models/Company');
      const company = await Company.findById(companyId);
      
      if (!company) {
        throw new Error('Company not found');
      }

      const scoringResult = await this.calculateFuelFitScore(company);
      const interpretation = this.getScoreInterpretation(scoringResult.score);

      return {
        company: {
          id: company.id,
          name: company.name,
          industry: company.industry_classification
        },
        score: scoringResult.score,
        interpretation,
        breakdown: scoringResult.breakdown,
        factors: scoringResult.factors,
        recommendations: this.generateRecommendations(scoringResult, company)
      };

    } catch (error) {
      logger.error('Error generating score report:', error);
      throw error;
    }
  }

  generateRecommendations(scoringResult, company) {
    const recommendations = [];
    const { breakdown } = scoringResult;

    if (breakdown.decisionMakers < 50) {
      recommendations.push('Enrich contact data to identify key decision makers');
    }

    if (breakdown.estimatedVolume < 50) {
      recommendations.push('Research actual fuel consumption patterns for better volume estimates');
    }

    if (breakdown.location < 70 && company.in_delivery_area) {
      recommendations.push('Prioritize due to proximity to delivery hub');
    }

    if (breakdown.industryType >= 80) {
      recommendations.push('High-value industry - prioritize outreach efforts');
    }

    if (breakdown.fleetSize >= 60) {
      recommendations.push('Large fleet detected - offer fleet fuel management services');
    }

    return recommendations;
  }
}

// Export singleton instance and class
const fuelFitScoringService = new FuelFitScoringService();

module.exports = {
  FuelFitScoringService,
  calculateFuelFitScore: (company) => fuelFitScoringService.calculateFuelFitScore(company),
  bulkCalculateScores: (companies) => fuelFitScoringService.bulkCalculateScores(companies),
  generateScoreReport: (companyId) => fuelFitScoringService.generateScoreReport(companyId),
  getScoreInterpretation: (score) => fuelFitScoringService.getScoreInterpretation(score)
};