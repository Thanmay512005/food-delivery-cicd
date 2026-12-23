# QuickBite — Food Delivery & DevOps Observability Platform

A full-stack food ordering application and DevOps monitoring lab. The MERN application manages menu items and orders; a Python exporter publishes business KPIs to Prometheus; Grafana and the React dashboard visualize the data.

## Architecture

```mermaid
flowchart LR
 Customer[Customer / Admin] --> Web[React + Vite]
 Web --> API[Node.js + Express]
 API --> DB[(MongoDB)]
 DB --> Exporter[Python Metrics Exporter]
 Exporter --> Prom[Prometheus]
 API --> Prom
 Prom --> Grafana[Grafana]
 Web --> Charts[Recharts Analytics]
```

## Technology
- Frontend: React, Vite, Recharts, responsive CSS
- Backend: Node.js, Express, Mongoose, prom-client
- Database: MongoDB
- Business metrics: Python 3, PyMongo, prometheus-client
- Observability: Prometheus and Grafana
- Containers: Docker, Docker Compose, Nginx
- CI: GitHub Actions

## Dashboard KPIs

Orders today and lifetime, today's revenue, lifetime revenue, average order value, highest order value, largest order quantity, best-selling item, category share, order status share, unique customers, average items per order, total items sold, delayed orders, delay rate, confirmed orders, average preparation time, hourly order trend, daily revenue trend and top customers.

The React dashboard uses API aggregations for business charts. Prometheus scrapes the API's HTTP/runtime metrics and a Python exporter that publishes corresponding business KPI time series. Grafana is provisioned with Prometheus as its default data source.

## Run with Docker (recommended)

Requirements: Docker Desktop / Docker Engine and Docker Compose v2.

1. Clone:
   ```bash
   git clone https://github.com/Thanmay512005/food-delivery-cicd.git
   cd food-delivery-cicd
   ```
2. Start all services:
   ```bash
   docker compose up --build -d
   ```
3. Open:
   - App and dashboard: http://localhost:8080
   - API health: http://localhost:5000/api/health
   - Prometheus: http://localhost:9090
   - Grafana: http://localhost:3000 (admin / change-me-now)

Place orders in the Menu tab; analytics refresh every 15 seconds. Stop with `docker compose down`. To also delete all persisted MongoDB/Prometheus/Grafana data, run `docker compose down -v` (destructive).

## Run without Docker

Start MongoDB locally. In separate terminals:

**API**
```bash
cd api
npm install
MONGODB_URI=mongodb://127.0.0.1:27017/quickbite npm run dev
```

**Python metrics exporter**
```bash
cd metrics
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
MONGODB_URI=mongodb://127.0.0.1:27017/quickbite python exporter.py
```

**React frontend**
```bash
cd web
npm install
npm run dev
```
Vite proxies `/api` to localhost:5000.

## API

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | API/database health |
| GET | `/api/menu` | 20 menu items |
| POST | `/api/orders` | Place an order |
| GET | `/api/orders` | Latest 100 orders |
| GET | `/api/analytics` | Dashboard aggregations |
| GET | `/metrics` | Node.js Prometheus metrics |

Example request:
```json
{"customer":"Asha","items":[{"itemId":"biryani","quantity":2}]}
```

## Prometheus metrics

Python exporter metrics include `quickbite_orders_total`, `quickbite_orders_today`, `quickbite_revenue_today_inr`, `quickbite_lifetime_revenue_inr`, `quickbite_average_order_value_inr`, `quickbite_highest_order_value_inr`, `quickbite_largest_order_quantity`, `quickbite_unique_customers`, `quickbite_items_sold_total`, `quickbite_delayed_orders_total`, `quickbite_confirmed_orders_total`, `quickbite_average_items_per_order`, `quickbite_average_prep_time_minutes`, and labelled item/category/status/hour/customer metrics.

Example PromQL:
```promql
quickbite_revenue_today_inr
quickbite_orders_total
topk(5, quickbite_item_orders_total)
sum by (status) (quickbite_orders_by_status)
```

## Tests and CI

```bash
cd api && npm install && npm test
cd ../web && npm install && npm run build
cd ../metrics && pip install -r requirements.txt && python -m py_compile exporter.py
```

GitHub Actions runs API tests, frontend build, Python syntax validation and Docker Compose config validation.

## Notes
- Analytics are calculated from persisted MongoDB records, not fabricated counters.
- "Today" uses UTC in both API and exporter. Adjust both if your business uses a different timezone.
- This is an educational demo; it does not integrate a payment gateway or real dispatch service.
- Change the Grafana sample password and configure secrets before public deployment.
