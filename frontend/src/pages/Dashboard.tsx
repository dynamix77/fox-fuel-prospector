import React from 'react';
import {
  Box,
  Grid,
  Card,
  CardContent,
  Typography,
  Paper,
  Chip,
  Button,
  LinearProgress,
} from '@mui/material';
import {
  Business as BusinessIcon,
  TrendingUp as TrendingUpIcon,
  LocalGasStation as FuelIcon,
  Map as MapIcon,
  Assessment as AnalyticsIcon,
} from '@mui/icons-material';
import { useQuery } from 'react-query';

// Components
import StatCard from '../components/dashboard/StatCard';
import RecentLeads from '../components/dashboard/RecentLeads';
import IndustryChart from '../components/dashboard/IndustryChart';
import GeographicChart from '../components/dashboard/GeographicChart';
import FuelVolumeChart from '../components/dashboard/FuelVolumeChart';
import TopProspects from '../components/dashboard/TopProspects';

// Services
import { getDashboardStats, getRecentActivity } from '../services/api';

const Dashboard: React.FC = () => {
  const { data: stats, isLoading: statsLoading } = useQuery(
    'dashboardStats',
    getDashboardStats,
    {
      refetchInterval: 5 * 60 * 1000, // Refresh every 5 minutes
    }
  );

  const { data: activity, isLoading: activityLoading } = useQuery(
    'recentActivity',
    getRecentActivity,
    {
      refetchInterval: 2 * 60 * 1000, // Refresh every 2 minutes
    }
  );

  const formatNumber = (num: number) => {
    if (num >= 1000000) {
      return (num / 1000000).toFixed(1) + 'M';
    }
    if (num >= 1000) {
      return (num / 1000).toFixed(1) + 'K';
    }
    return num.toString();
  };

  if (statsLoading) {
    return (
      <Box sx={{ width: '100%', mt: 2 }}>
        <LinearProgress />
        <Typography variant="h6" sx={{ mt: 2, textAlign: 'center' }}>
          Loading dashboard...
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ flexGrow: 1 }}>
      {/* Header */}
      <Box sx={{ mb: 4 }}>
        <Typography variant="h4" component="h1" gutterBottom>
          Fox Fuel Prospector Dashboard
        </Typography>
        <Typography variant="subtitle1" color="text.secondary">
          B2B lead discovery and fuel demand analytics
        </Typography>
      </Box>

      {/* Key Metrics */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard
            title="Total Companies"
            value={stats?.totalCompanies || 0}
            icon={<BusinessIcon />}
            color="primary"
            trend={stats?.companyGrowth}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard
            title="Qualified Leads"
            value={stats?.qualifiedLeads || 0}
            icon={<TrendingUpIcon />}
            color="success"
            trend={stats?.leadGrowth}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard
            title="Est. Monthly Gallons"
            value={formatNumber(stats?.totalEstimatedGallons || 0)}
            icon={<FuelIcon />}
            color="warning"
            trend={stats?.volumeGrowth}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard
            title="Avg. Fuel Score"
            value={stats?.avgFuelScore?.toFixed(1) || '0.0'}
            icon={<AnalyticsIcon />}
            color="info"
            trend={stats?.scoreGrowth}
          />
        </Grid>
      </Grid>

      {/* Main Content Grid */}
      <Grid container spacing={3}>
        {/* Left Column */}
        <Grid item xs={12} lg={8}>
          {/* Industry Distribution */}
          <Card sx={{ mb: 3 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Industry Distribution
              </Typography>
              <IndustryChart />
            </CardContent>
          </Card>

          {/* Geographic Distribution */}
          <Card sx={{ mb: 3 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Geographic Distribution
              </Typography>
              <GeographicChart />
            </CardContent>
          </Card>

          {/* Fuel Volume Trends */}
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Estimated Fuel Volume Trends
              </Typography>
              <FuelVolumeChart />
            </CardContent>
          </Card>
        </Grid>

        {/* Right Column */}
        <Grid item xs={12} lg={4}>
          {/* Quick Actions */}
          <Card sx={{ mb: 3 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Quick Actions
              </Typography>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Button
                  variant="contained"
                  startIcon={<BusinessIcon />}
                  href="/companies"
                  fullWidth
                >
                  Browse Companies
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<MapIcon />}
                  href="/map"
                  fullWidth
                >
                  View Map
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<AnalyticsIcon />}
                  href="/analytics"
                  fullWidth
                >
                  Analytics
                </Button>
              </Box>
            </CardContent>
          </Card>

          {/* Top Prospects */}
          <Card sx={{ mb: 3 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Top Prospects
              </Typography>
              <TopProspects />
            </CardContent>
          </Card>

          {/* Recent Activity */}
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Recent Activity
              </Typography>
              <RecentLeads activity={activity} loading={activityLoading} />
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Data Sources Status */}
      <Card sx={{ mt: 3 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Data Sources Status
          </Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={6} md={3}>
              <Paper sx={{ p: 2, textAlign: 'center' }}>
                <Typography variant="body2" color="text.secondary">
                  DOT Database
                </Typography>
                <Chip
                  label="Active"
                  color="success"
                  size="small"
                  sx={{ mt: 1 }}
                />
              </Paper>
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <Paper sx={{ p: 2, textAlign: 'center' }}>
                <Typography variant="body2" color="text.secondary">
                  FAA Registry
                </Typography>
                <Chip
                  label="Active"
                  color="success"
                  size="small"
                  sx={{ mt: 1 }}
                />
              </Paper>
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <Paper sx={{ p: 2, textAlign: 'center' }}>
                <Typography variant="body2" color="text.secondary">
                  Apollo.io
                </Typography>
                <Chip
                  label="Active"
                  color="success"
                  size="small"
                  sx={{ mt: 1 }}
                />
              </Paper>
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <Paper sx={{ p: 2, textAlign: 'center' }}>
                <Typography variant="body2" color="text.secondary">
                  Zoho CRM
                </Typography>
                <Chip
                  label="Synced"
                  color="info"
                  size="small"
                  sx={{ mt: 1 }}
                />
              </Paper>
            </Grid>
          </Grid>
        </CardContent>
      </Card>
    </Box>
  );
};

export default Dashboard;