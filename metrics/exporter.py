import os
import time
from datetime import datetime, timezone
from pymongo import MongoClient
from prometheus_client import Gauge, start_http_server

client=MongoClient(os.getenv("MONGODB_URI","mongodb://127.0.0.1:27017/quickbite"),tz_aware=True,serverSelectionTimeoutMS=10000)
db=client.get_default_database()
port=int(os.getenv("METRICS_PORT","9108"))
interval=int(os.getenv("EXPORT_INTERVAL_SECONDS","15"))

def gauge(name,help_text,labels=()):
    return Gauge(name,help_text,list(labels))

metrics={
 "orders":gauge("quickbite_orders_total","Lifetime non-cancelled orders"),
 "today":gauge("quickbite_orders_today","Non-cancelled orders created today UTC"),
 "today_revenue":gauge("quickbite_revenue_today_inr","Revenue today INR"),
 "lifetime_revenue":gauge("quickbite_lifetime_revenue_inr","Lifetime revenue INR"),
 "average":gauge("quickbite_average_order_value_inr","Average order value INR"),
 "highest":gauge("quickbite_highest_order_value_inr","Highest order value INR"),
 "largest_qty":gauge("quickbite_largest_order_quantity","Largest quantity in one order"),
 "customers":gauge("quickbite_unique_customers","Unique customers"),
 "items_sold":gauge("quickbite_items_sold_total","Total item units sold"),
 "delayed":gauge("quickbite_delayed_orders_total","Delayed orders"),
 "confirmed":gauge("quickbite_confirmed_orders_total","Confirmed orders"),
 "average_items":gauge("quickbite_average_items_per_order","Average item units per order"),
 "prep":gauge("quickbite_average_prep_time_minutes","Average preparation time minutes"),
 "item_qty":gauge("quickbite_item_orders_total","Units sold per item",["item"]),
 "item_revenue":gauge("quickbite_item_revenue_inr","Revenue per item INR",["item"]),
 "category":gauge("quickbite_category_orders_total","Units sold per category",["category"]),
 "status":gauge("quickbite_orders_by_status","Orders by status",["status"]),
 "hour":gauge("quickbite_orders_by_hour","Orders created per UTC hour today",["hour"]),
 "customer_spend":gauge("quickbite_customer_spend_inr","Customer lifetime spend INR",["customer"])
}

def refresh():
    now=datetime.now(timezone.utc)
    start=datetime(now.year,now.month,now.day,tzinfo=timezone.utc)
    orders=list(db.orders.find({"status":{"$ne":"cancelled"}}))
    today=[o for o in orders if o.get("createdAt",now)>=start]
    total=sum(float(o.get("totalAmount",0)) for o in orders)
    today_total=sum(float(o.get("totalAmount",0)) for o in today)
    quantities=[int(o.get("totalQuantity",0)) for o in orders]
    m=metrics
    m["orders"].set(len(orders));m["today"].set(len(today));m["today_revenue"].set(today_total)
    m["lifetime_revenue"].set(total);m["average"].set(total/len(orders) if orders else 0)
    m["highest"].set(max((float(o.get("totalAmount",0)) for o in orders),default=0))
    m["largest_qty"].set(max(quantities,default=0))
    m["customers"].set(len({o.get("customer") for o in orders if o.get("customer")}))
    m["items_sold"].set(sum(quantities))
    m["delayed"].set(sum(o.get("status")=="delayed" for o in orders))
    m["confirmed"].set(sum(o.get("status")=="confirmed" for o in orders))
    m["average_items"].set(sum(quantities)/len(orders) if orders else 0)
    m["prep"].set(sum(float(o.get("estimatedPrepMinutes",0)) for o in orders)/len(orders) if orders else 0)
    item_qty={};item_sales={};categories={};statuses={};spend={}
    hours={str(h).zfill(2):0 for h in range(24)}
    for o in orders:
        status=o.get("status","unknown");statuses[status]=statuses.get(status,0)+1
        customer=o.get("customer","Unknown");spend[customer]=spend.get(customer,0)+float(o.get("totalAmount",0))
        created=o.get("createdAt")
        if created and created>=start:hours[str(created.astimezone(timezone.utc).hour).zfill(2)]+=1
        for item in o.get("items",[]):
            name=item.get("name","Unknown");category=item.get("category","Other")
            qty=int(item.get("quantity",0));item_qty[name]=item_qty.get(name,0)+qty
            item_sales[name]=item_sales.get(name,0)+qty*float(item.get("unitPrice",0))
            categories[category]=categories.get(category,0)+qty
    for key,values in [("item_qty",item_qty),("item_revenue",item_sales),("category",categories),("status",statuses),("customer_spend",spend)]:
        metric=m[key];label=metric._labelnames[0];metric.clear()
        for name,value in values.items():metric.labels(**{label:name}).set(value)
    m["hour"].clear()
    for hour,count in hours.items():m["hour"].labels(hour=hour).set(count)

if __name__=="__main__":
    start_http_server(port)
    print("QuickBite business metrics exporter listening on",port,flush=True)
    while True:
        try:refresh()
        except Exception as error:print("Metrics refresh failed:",error,flush=True)
        time.sleep(interval)
