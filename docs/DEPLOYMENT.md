# Fox Fuel Prospector - Deployment Guide

## Overview

This document provides comprehensive instructions for deploying the Fox Fuel B2B Prospecting Application to production environments.

## Prerequisites

### System Requirements
- Docker Engine 20.10+
- Docker Compose 2.0+
- 4+ GB RAM
- 20+ GB disk space
- Ubuntu 20.04+ / CentOS 8+ / Amazon Linux 2

### External Services
- PostgreSQL 14+ with PostGIS extension
- Redis 7.0+
- Mapbox account with API token
- External API keys:
  - Apollo.io API key
  - Clearbit API key
  - Hunter.io API key
  - Zoho CRM credentials

## Quick Start Deployment

### 1. Clone Repository
```bash
git clone <repository-url>
cd fox-fuel-prospector
```

### 2. Environment Configuration
```bash
# Copy environment template
cp .env.example .env

# Edit with your values
nano .env
```

Required environment variables:
```bash
# Database
DATABASE_URL=postgresql://fox_fuel_user:your_password@database:5432/fox_fuel_prospector
REDIS_URL=redis://redis:6379

# Security
JWT_SECRET=your_secure_jwt_secret_min_32_chars
ENCRYPTION_KEY=your_32_character_encryption_key

# External APIs
APOLLO_API_KEY=your_apollo_api_key
CLEARBIT_API_KEY=your_clearbit_api_key
HUNTER_API_KEY=your_hunter_api_key

# Zoho CRM
ZOHO_CLIENT_ID=your_zoho_client_id
ZOHO_CLIENT_SECRET=your_zoho_client_secret
ZOHO_REFRESH_TOKEN=your_zoho_refresh_token

# Maps
REACT_APP_MAPBOX_TOKEN=your_mapbox_token
```

### 3. Deploy with Docker
```bash
# Build and start all services
docker-compose up -d

# Check service status
docker-compose ps

# View logs
docker-compose logs -f backend
docker-compose logs -f frontend
```

### 4. Initialize Database
```bash
# Run database migrations and seed data
docker-compose exec backend npm run db:migrate
docker-compose exec backend npm run db:seed
```

### 5. Verify Deployment
```bash
# Check application health
curl http://localhost/health

# Access dashboard
open http://localhost:3000
```

## Production Deployment

### AWS EC2 Deployment

#### 1. Launch EC2 Instance
```bash
# Use Ubuntu 20.04 LTS
# Instance type: t3.large (minimum)
# Security groups: 22 (SSH), 80 (HTTP), 443 (HTTPS)
```

#### 2. Server Setup
```bash
# Connect to instance
ssh -i your-key.pem ubuntu@your-instance-ip

# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo usermod -aG docker ubuntu

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose
```

#### 3. Application Deployment
```bash
# Clone repository
git clone <repository-url>
cd fox-fuel-prospector

# Configure environment
cp .env.example .env
nano .env

# Deploy
docker-compose -f docker-compose.prod.yml up -d
```

### SSL Certificate Setup
```bash
# Install Certbot
sudo apt install certbot

# Get certificate
sudo certbot certonly --standalone -d your-domain.com

# Update nginx configuration
# Copy certificates to nginx/ssl/
sudo cp /etc/letsencrypt/live/your-domain.com/fullchain.pem nginx/ssl/
sudo cp /etc/letsencrypt/live/your-domain.com/privkey.pem nginx/ssl/

# Restart nginx
docker-compose restart nginx
```

## Database Management

### Backup
```bash
# Automated backup script
docker-compose exec database pg_dump -U fox_fuel_user fox_fuel_prospector > backup_$(date +%Y%m%d_%H%M%S).sql

# Backup with compression
docker-compose exec database pg_dump -U fox_fuel_user -Fc fox_fuel_prospector > backup_$(date +%Y%m%d_%H%M%S).dump
```

### Restore
```bash
# From SQL backup
docker-compose exec -T database psql -U fox_fuel_user -d fox_fuel_prospector < backup_file.sql

# From compressed backup
docker-compose exec -T database pg_restore -U fox_fuel_user -d fox_fuel_prospector backup_file.dump
```

### Performance Tuning
```sql
-- Database optimization queries
ALTER SYSTEM SET shared_buffers = '256MB';
ALTER SYSTEM SET effective_cache_size = '1GB';
ALTER SYSTEM SET maintenance_work_mem = '64MB';
ALTER SYSTEM SET checkpoint_completion_target = 0.9;
ALTER SYSTEM SET wal_buffers = '16MB';
SELECT pg_reload_conf();
```

## Monitoring and Logging

### Application Monitoring
```bash
# View real-time logs
docker-compose logs -f --tail=100 backend
docker-compose logs -f --tail=100 frontend
docker-compose logs -f --tail=100 database

# Check resource usage
docker stats
```

### Health Checks
```bash
# Backend health check
curl http://localhost:5000/health

# Database connectivity
docker-compose exec database pg_isready -U fox_fuel_user

# Redis connectivity
docker-compose exec redis redis-cli ping
```

### Log Rotation
```bash
# Configure Docker log rotation
# Add to /etc/docker/daemon.json
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}

# Restart Docker
sudo systemctl restart docker
```

## Scaling and Performance

### Horizontal Scaling
```yaml
# docker-compose.scale.yml
services:
  backend:
    scale: 3
  
  nginx:
    ports:
      - "80:80"
    depends_on:
      - backend
```

### Load Balancer Configuration
```nginx
# nginx/nginx.conf
upstream backend {
    server backend_1:5000;
    server backend_2:5000;
    server backend_3:5000;
}

server {
    location /api {
        proxy_pass http://backend;
    }
}
```

### Caching Strategy
```bash
# Redis configuration for production
# Add to docker-compose.prod.yml
redis:
  command: redis-server --maxmemory 512mb --maxmemory-policy allkeys-lru
  sysctls:
    net.core.somaxconn: 1024
```

## Security

### Network Security
```bash
# Firewall configuration
sudo ufw enable
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw deny 5432/tcp  # Block direct database access
sudo ufw deny 6379/tcp  # Block direct Redis access
```

### Application Security
```bash
# Set secure environment variables
export NODE_ENV=production
export APP_DEBUG=false

# Use secrets management
# AWS Secrets Manager / Azure Key Vault integration
```

### Database Security
```sql
-- Create read-only user for reporting
CREATE USER fox_fuel_readonly WITH PASSWORD 'secure_readonly_password';
GRANT CONNECT ON DATABASE fox_fuel_prospector TO fox_fuel_readonly;
GRANT USAGE ON SCHEMA public TO fox_fuel_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO fox_fuel_readonly;
```

## Backup and Recovery

### Automated Backup Script
```bash
#!/bin/bash
# backup.sh

DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/backups"
DB_BACKUP="$BACKUP_DIR/db_backup_$DATE.dump"
APP_BACKUP="$BACKUP_DIR/app_backup_$DATE.tar.gz"

# Database backup
docker-compose exec -T database pg_dump -U fox_fuel_user -Fc fox_fuel_prospector > "$DB_BACKUP"

# Application backup
tar -czf "$APP_BACKUP" --exclude=node_modules --exclude=.git .

# Upload to S3 (optional)
aws s3 cp "$DB_BACKUP" s3://your-backup-bucket/database/
aws s3 cp "$APP_BACKUP" s3://your-backup-bucket/application/

# Cleanup old backups (keep 7 days)
find $BACKUP_DIR -name "*.dump" -mtime +7 -delete
find $BACKUP_DIR -name "*.tar.gz" -mtime +7 -delete
```

### Cron Job Setup
```bash
# Add to crontab
crontab -e

# Backup daily at 2 AM
0 2 * * * /path/to/backup.sh > /var/log/backup.log 2>&1
```

## Troubleshooting

### Common Issues

#### Application Won't Start
```bash
# Check logs
docker-compose logs backend
docker-compose logs database

# Check environment variables
docker-compose exec backend env | grep -E "(DATABASE|REDIS|JWT)"

# Verify database connection
docker-compose exec backend npm run db:test
```

#### High Memory Usage
```bash
# Check resource usage
docker stats

# Optimize Node.js memory
# Add to docker-compose.yml
environment:
  NODE_OPTIONS: "--max_old_space_size=512"
```

#### Slow Database Queries
```sql
-- Enable query logging
ALTER SYSTEM SET log_statement = 'all';
ALTER SYSTEM SET log_min_duration_statement = 1000;
SELECT pg_reload_conf();

-- Check slow queries
SELECT query, mean_time, calls 
FROM pg_stat_statements 
ORDER BY mean_time DESC 
LIMIT 10;
```

### Support

For deployment issues:
1. Check application logs
2. Verify environment configuration
3. Test external API connectivity
4. Review database connections
5. Contact support with detailed error logs

## Maintenance

### Regular Tasks
- Weekly database backups verification
- Monthly security updates
- Quarterly dependency updates
- Annual SSL certificate renewal

### Update Procedure
```bash
# 1. Backup current deployment
./backup.sh

# 2. Pull latest changes
git pull origin main

# 3. Update containers
docker-compose pull
docker-compose up -d

# 4. Run migrations if needed
docker-compose exec backend npm run db:migrate

# 5. Verify deployment
curl http://localhost/health
```