import React, { useState, useCallback, useMemo } from 'react';
import { Box, Card, CardContent, Typography, Chip, IconButton, Drawer, useTheme } from '@mui/material';
import { Close as CloseIcon, Business as BusinessIcon } from '@mui/icons-material';
import { MapProvider, Map } from 'react-map-gl';
import { DeckGL } from '@deck.gl/react/typed';
import { ScatterplotLayer } from '@deck.gl/layers/typed';
import { useQuery } from 'react-query';

// Components
import MapFilters from '../components/map/MapFilters';
import CompanyPopup from '../components/map/CompanyPopup';

// Services
import { getCompaniesForMap } from '../services/api';

// Types
interface Company {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  fuel_fit_score: number;
  industry_name: string;
  estimated_monthly_gallons: number;
  lead_status: string;
  in_delivery_area: boolean;
}

interface ViewState {
  latitude: number;
  longitude: number;
  zoom: number;
  pitch: number;
  bearing: number;
}

const MAPBOX_TOKEN = process.env.REACT_APP_MAPBOX_TOKEN;

const INITIAL_VIEW_STATE: ViewState = {
  latitude: 40.0, // Center of Philadelphia/NJ area
  longitude: -75.0,
  zoom: 8,
  pitch: 0,
  bearing: 0,
};

const MapView: React.FC = () => {
  const theme = useTheme();
  const [viewState, setViewState] = useState<ViewState>(INITIAL_VIEW_STATE);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [filters, setFilters] = useState({
    industry: '',
    minScore: 0,
    maxScore: 100,
    leadStatus: '',
    inDeliveryArea: false,
  });

  const { data: companies = [], isLoading } = useQuery(
    ['companiesMap', filters],
    () => getCompaniesForMap(filters),
    {
      staleTime: 5 * 60 * 1000, // 5 minutes
    }
  );

  const getScoreColor = (score: number) => {
    if (score >= 80) return [255, 87, 51]; // Hot - Red-orange
    if (score >= 60) return [255, 193, 7]; // Warm - Yellow
    if (score >= 40) return [76, 175, 80]; // Lukewarm - Green
    if (score >= 20) return [33, 150, 243]; // Cold - Blue
    return [158, 158, 158]; // Very cold - Gray
  };

  const getScoreSize = (score: number) => {
    return Math.max(8, (score / 100) * 25);
  };

  const scatterplotLayer = useMemo(
    () =>
      new ScatterplotLayer({
        id: 'companies',
        data: companies,
        getPosition: (d: Company) => [d.longitude, d.latitude],
        getRadius: (d: Company) => getScoreSize(d.fuel_fit_score),
        getFillColor: (d: Company) => getScoreColor(d.fuel_fit_score),
        getLineColor: [255, 255, 255],
        getLineWidth: 2,
        stroked: true,
        filled: true,
        radiusMinPixels: 8,
        radiusMaxPixels: 25,
        pickable: true,
        onHover: ({ object, x, y }) => {
          // Handle hover tooltip if needed
        },
        onClick: ({ object }) => {
          if (object) {
            setSelectedCompany(object as Company);
          }
        },
        updateTriggers: {
          getFillColor: filters,
          getRadius: filters,
        },
      }),
    [companies, filters]
  );

  const handleFilterChange = useCallback((newFilters: typeof filters) => {
    setFilters(newFilters);
  }, []);

  if (!MAPBOX_TOKEN) {
    return (
      <Box sx={{ p: 3 }}>
        <Typography variant="h6" color="error">
          Mapbox token not configured. Please add REACT_APP_MAPBOX_TOKEN to your environment.
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ height: '100vh', position: 'relative' }}>
      {/* Map Container */}
      <Box sx={{ height: '100%', width: '100%' }}>
        <MapProvider>
          <DeckGL
            viewState={viewState}
            onViewStateChange={({ viewState }) => setViewState(viewState)}
            controller={true}
            layers={[scatterplotLayer]}
            getTooltip={({ object }) => {
              if (!object) return null;
              const company = object as Company;
              return {
                html: `
                  <div style="padding: 8px; background: white; border-radius: 4px; box-shadow: 0 2px 8px rgba(0,0,0,0.15);">
                    <div style="font-weight: bold; margin-bottom: 4px;">${company.name}</div>
                    <div style="font-size: 12px; color: #666;">
                      Industry: ${company.industry_name}<br/>
                      Fuel Score: ${company.fuel_fit_score}<br/>
                      Est. Monthly: ${company.estimated_monthly_gallons?.toLocaleString()} gal
                    </div>
                  </div>
                `,
                style: {
                  backgroundColor: 'transparent',
                  fontSize: '14px',
                },
              };
            }}
          >
            <Map
              mapboxAccessToken={MAPBOX_TOKEN}
              mapStyle="mapbox://styles/mapbox/light-v10"
              style={{ width: '100%', height: '100%' }}
            />
          </DeckGL>
        </MapProvider>
      </Box>

      {/* Filters Panel */}
      <Card
        sx={{
          position: 'absolute',
          top: 16,
          left: 16,
          width: 320,
          maxHeight: '80vh',
          overflow: 'auto',
          zIndex: 1000,
        }}
      >
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Map Filters
          </Typography>
          <MapFilters
            filters={filters}
            onFiltersChange={handleFilterChange}
            totalCompanies={companies.length}
            loading={isLoading}
          />
        </CardContent>
      </Card>

      {/* Legend */}
      <Card
        sx={{
          position: 'absolute',
          bottom: 16,
          left: 16,
          zIndex: 1000,
        }}
      >
        <CardContent sx={{ pb: '16px !important' }}>
          <Typography variant="subtitle2" gutterBottom>
            Fuel Fit Score Legend
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            {[
              { label: 'Hot (80-100)', color: [255, 87, 51] },
              { label: 'Warm (60-79)', color: [255, 193, 7] },
              { label: 'Lukewarm (40-59)', color: [76, 175, 80] },
              { label: 'Cold (20-39)', color: [33, 150, 243] },
              { label: 'Very Cold (0-19)', color: [158, 158, 158] },
            ].map(({ label, color }) => (
              <Box key={label} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Box
                  sx={{
                    width: 12,
                    height: 12,
                    borderRadius: '50%',
                    backgroundColor: `rgb(${color.join(',')})`,
                    border: '1px solid #fff',
                  }}
                />
                <Typography variant="caption">{label}</Typography>
              </Box>
            ))}
          </Box>
        </CardContent>
      </Card>

      {/* Statistics */}
      <Card
        sx={{
          position: 'absolute',
          top: 16,
          right: 16,
          zIndex: 1000,
        }}
      >
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Map Statistics
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <Typography variant="body2">
              <strong>Total Companies:</strong> {companies.length.toLocaleString()}
            </Typography>
            <Typography variant="body2">
              <strong>In Delivery Area:</strong>{' '}
              {companies.filter(c => c.in_delivery_area).length.toLocaleString()}
            </Typography>
            <Typography variant="body2">
              <strong>Est. Total Volume:</strong>{' '}
              {companies
                .reduce((sum, c) => sum + (c.estimated_monthly_gallons || 0), 0)
                .toLocaleString()}{' '}
              gal/month
            </Typography>
            <Typography variant="body2">
              <strong>Avg. Fuel Score:</strong>{' '}
              {companies.length > 0
                ? (
                    companies.reduce((sum, c) => sum + c.fuel_fit_score, 0) / companies.length
                  ).toFixed(1)
                : '0.0'}
            </Typography>
          </Box>
        </CardContent>
      </Card>

      {/* Company Details Drawer */}
      <Drawer
        anchor="right"
        open={!!selectedCompany}
        onClose={() => setSelectedCompany(null)}
        sx={{
          '& .MuiDrawer-paper': {
            width: 400,
            p: 2,
          },
        }}
      >
        {selectedCompany && (
          <Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
              <Typography variant="h6">Company Details</Typography>
              <IconButton onClick={() => setSelectedCompany(null)}>
                <CloseIcon />
              </IconButton>
            </Box>
            <CompanyPopup company={selectedCompany} onClose={() => setSelectedCompany(null)} />
          </Box>
        )}
      </Drawer>
    </Box>
  );
};

export default MapView;