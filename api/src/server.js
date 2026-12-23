const express=require("express"),mongoose=require("mongoose"),cors=require("cors"),helmet=require("helmet"),morgan=require("morgan"),rateLimit=require("express-rate-limit"),prom=require("prom-client");
const Order=require("./models/Order"),menu=require("./menu");
const app=express(),registry=new prom.Registry();
app.use(helmet({crossOriginResourcePolicy:{policy:"cross-origin"}}));app.use(cors({origin:process.env.CORS_ORIGIN?process.env.CORS_ORIGIN.split(","):true}));app.use(express.json({limit:"100kb"}));app.use(morgan("combined"));app.use("/api",rateLimit({windowMs:60000,limit:300}));
prom.collectDefaultMetrics({register:registry,prefix:"quickbite_api_"});
const requests=new prom.Counter({name:"quickbite_api_http_requests_total",help:"API HTTP requests",labelNames:["method","route","status"],registers:[registry]});
const latency=new prom.Histogram({name:"quickbite_api_http_request_duration_seconds",help:"API request duration",labelNames:["method","route"],registers:[registry]});
app.use((req,res,next)=>{const end=latency.startTimer({method:req.method,route:req.path});res.on("finish",()=>{end();requests.labels(req.method,req.route?.path||req.path,String(res.statusCode)).inc()});next()});
app.get("/api/health",(req,res)=>res.json({status:mongoose.connection.readyState===1?"healthy":"starting",service:"quickbite-api",database:mongoose.connection.readyState===1?"connected":"disconnected"}));
app.get("/metrics",async(req,res)=>{res.set("Content-Type",registry.contentType);res.end(await registry.metrics())});
app.get("/api/menu",(req,res)=>res.json({menu}));
app.get("/api/orders",async(req,res,next)=>{try{const orders=await Order.find().sort({createdAt:-1}).limit(100).lean();res.json({orders,total:await Order.countDocuments()})}catch(e){next(e)}});
app.post("/api/orders",async(req,res,next)=>{try{
 const customer=String(req.body.customer||"").trim(),requested=req.body.items;
 if(!customer||customer.length>60)return res.status(400).json({error:"Enter a customer name (1–60 characters)."});
 if(!Array.isArray(requested)||!requested.length)return res.status(400).json({error:"Add at least one menu item."});
 const items=[];for(const row of requested){const item=menu.find(x=>x.itemId===String(row.itemId)),quantity=Number(row.quantity);if(!item||!Number.isInteger(quantity)||quantity<1||quantity>50)return res.status(400).json({error:"Invalid menu item or quantity (1–50)."});items.push({itemId:item.itemId,name:item.name,category:item.category,unitPrice:item.price,quantity})}
 const totalQuantity=items.reduce((s,x)=>s+x.quantity,0),totalAmount=items.reduce((s,x)=>s+x.unitPrice*x.quantity,0),estimatedPrepMinutes=Math.max(...items.map(x=>menu.find(m=>m.itemId===x.itemId).prepTime));
 const order=await Order.create({customer,items,totalQuantity,totalAmount,estimatedPrepMinutes});res.status(201).json({message:"Order placed successfully",order});
 }catch(e){next(e)}});
app.get("/api/analytics",async(req,res,next)=>{try{
 const now=new Date(),start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));
 const [orders,todayOrders]=await Promise.all([Order.find({status:{$ne:"cancelled"}}).lean(),Order.find({createdAt:{$gte:start},status:{$ne:"cancelled"}}).lean()]);
 const revenue=a=>a.reduce((s,o)=>s+o.totalAmount,0),totalRevenue=revenue(orders),todayRevenue=revenue(todayOrders),items=new Map(),categories=new Map(),statuses=new Map(),customers=new Map(),hours=new Map(Array.from({length:24},(_,h)=>[String(h).padStart(2,"0")+":00",0])),days=new Map();
 let totalItems=0,prep=0;
 for(const o of orders){statuses.set(o.status,(statuses.get(o.status)||0)+1);customers.set(o.customer,(customers.get(o.customer)||0)+o.totalAmount);prep+=o.estimatedPrepMinutes||0;const d=new Date(o.createdAt),day=d.toISOString().slice(0,10);days.set(day,(days.get(day)||0)+o.totalAmount);if(d>=start){const h=String(d.getUTCHours()).padStart(2,"0")+":00";hours.set(h,(hours.get(h)||0)+1)}
 for(const i of o.items){totalItems+=i.quantity;const old=items.get(i.name)||{name:i.name,quantity:0,revenue:0};old.quantity+=i.quantity;old.revenue+=i.unitPrice*i.quantity;items.set(i.name,old);categories.set(i.category,(categories.get(i.category)||0)+i.quantity)}}
 const itemStats=[...items.values()].sort((a,b)=>b.quantity-a.quantity),topCustomers=[...customers].map(([name,spent])=>({name,spent})).sort((a,b)=>b.spent-a.spent).slice(0,5),delayed=statuses.get("delayed")||0;
 res.json({kpis:{totalOrders:orders.length,todayOrders:todayOrders.length,totalRevenue,todayRevenue,averageOrderValue:orders.length?totalRevenue/orders.length:0,highestOrderValue:orders.reduce((m,o)=>Math.max(m,o.totalAmount),0),largestOrderQuantity:orders.reduce((m,o)=>Math.max(m,o.totalQuantity),0),bestSellingItem:itemStats[0]?.name||"—",uniqueCustomers:customers.size,totalItemsSold:totalItems,averageItemsPerOrder:orders.length?totalItems/orders.length:0,delayedOrders:delayed,confirmedOrders:statuses.get("confirmed")||0,delayedRate:orders.length?delayed/orders.length*100:0,averagePrepMinutes:orders.length?prep/orders.length:0,topCustomer:topCustomers[0]?.name||"—"},charts:{topItems:itemStats.slice(0,8),categories:[...categories].map(([name,value])=>({name,value})),statuses:[...statuses].map(([name,value])=>({name,value})),hourly:[...hours].map(([hour,orders])=>({hour,orders})),dailyRevenue:[...days].sort(([a],[b])=>a.localeCompare(b)).slice(-7).map(([date,revenue])=>({date,revenue})),topCustomers},generatedAt:new Date().toISOString()});
 }catch(e){next(e)}});
app.use((err,req,res,next)=>{console.error(err);res.status(500).json({error:"Internal server error"})});
async function start(){await mongoose.connect(process.env.MONGODB_URI||"mongodb://127.0.0.1:27017/quickbite",{serverSelectionTimeoutMS:10000});app.listen(Number(process.env.PORT||5000),"0.0.0.0",()=>console.log("QuickBite API listening"))}
if(require.main===module)start().catch(e=>{console.error("API startup failed",e);process.exit(1)});
module.exports={app,start};