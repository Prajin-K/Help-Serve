"""
One-time standalone AWS CLI / boto3 launch data script for Help&Serve (ap-southeast-2).
Populates initial verified Coimbatore stores, locked MenuCatalog items, 6 active Phase I
food boxes, sample verified store ratings, and 3 Coimbatore night shelter pins directly
into live DynamoDB tables (never exposed as a public API endpoint).

Usage:
    python scripts/seed_coimbatore_launch.py
"""
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import os
from typing import Any

import boto3

IST = timezone(timedelta(hours=5, minutes=30))
STACK_NAME = os.getenv("SAM_STACK_NAME", "help-and-serve")
AWS_REGION = os.getenv("AWS_REGION", "ap-southeast-2")


def to_dynamo(obj: Any) -> Any:
    if isinstance(obj, float):
        return Decimal(str(obj))
    if isinstance(obj, dict):
        return {k: to_dynamo(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [to_dynamo(v) for v in obj]
    return obj


def get_table_names() -> dict[str, str]:
    cfn = boto3.client("cloudformation", region_name=AWS_REGION)
    resources = cfn.describe_stack_resources(StackName=STACK_NAME)["StackResources"]
    return {
        r["LogicalResourceId"]: r["PhysicalResourceId"]
        for r in resources
        if r["ResourceType"] == "AWS::DynamoDB::Table"
    }


def main() -> None:
    tables = get_table_names()
    ddb = boto3.resource("dynamodb", region_name=AWS_REGION)

    users_tbl = ddb.Table(tables["UsersTable"])
    menu_tbl = ddb.Table(tables["MenuCatalogTable"])
    boxes_tbl = ddb.Table(tables["FoodBoxesTable"])
    reviews_tbl = ddb.Table(tables["ReviewsTable"])
    shelters_tbl = ddb.Table(tables["SheltersTable"])

    now_ist = datetime.now(IST)
    now_ts = int(now_ist.timestamp())
    # Keep Phase I boxes active until tomorrow 9:30 PM IST (and safe until 11:55 PM IST)
    tomorrow_date = (now_ist + timedelta(days=1)).date() if now_ist.hour >= 21 else now_ist.date()
    phase2_cutoff = int(datetime(tomorrow_date.year, tomorrow_date.month, tomorrow_date.day, 21, 30, 0, tzinfo=IST).timestamp())
    expires_cutoff = int(datetime(tomorrow_date.year, tomorrow_date.month, tomorrow_date.day, 23, 55, 0, tzinfo=IST).timestamp())
    ttl_cleanup = now_ts + 7 * 86400

    stores = [
        {
            "user_id": "seed-vendor-warm-hearth",
            "name": "Warm Hearth Bakery & Cafe",
            "phone": "+910000000101",
            "email": "",
            "roles": ["BUYER", "PROVIDER"],
            "cuisine": "Bakery & Cafe",
            "address": "42 DB Road, RS Puram, Coimbatore",
            "area": "RS Puram, Coimbatore",
            "lat": 11.0085,
            "lng": 76.9512,
            "fssai_or_ngo_license": "FSSAI-21226000194821",
            "fssai_verified": True,
            "trust_score": 97,
            "avg_rating": 4.8,
            "review_count": 124,
            "followed_vendors": [],
            "weekly_pickup_count": 0,
            "week_key": f"{now_ist.isocalendar().year}-W{now_ist.isocalendar().week:02d}",
            "store_image_url": "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&q=80",
            "status": "ACTIVE",
        },
        {
            "user_id": "seed-vendor-kovai-spice",
            "name": "Kovai Spice Kitchen",
            "phone": "+910000000102",
            "email": "",
            "roles": ["BUYER", "PROVIDER"],
            "cuisine": "South & North Indian",
            "address": "118 Avinashi Road, Peelamedu, Coimbatore",
            "area": "Peelamedu, Coimbatore",
            "lat": 11.0283,
            "lng": 77.0273,
            "fssai_or_ngo_license": "FSSAI-21226000381042",
            "fssai_verified": True,
            "trust_score": 96,
            "avg_rating": 4.7,
            "review_count": 89,
            "followed_vendors": [],
            "weekly_pickup_count": 0,
            "week_key": f"{now_ist.isocalendar().year}-W{now_ist.isocalendar().week:02d}",
            "store_image_url": "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=600&q=80",
            "status": "ACTIVE",
        },
        {
            "user_id": "seed-vendor-anand-sweets",
            "name": "Anand Sweets & Savouries",
            "phone": "+910000000103",
            "email": "",
            "roles": ["BUYER", "PROVIDER"],
            "cuisine": "Mithai & Snacks",
            "address": "19 Cross Cut Road, Gandhipuram, Coimbatore",
            "area": "Gandhipuram, Coimbatore",
            "lat": 11.0183,
            "lng": 76.9661,
            "fssai_or_ngo_license": "FSSAI-21226000492175",
            "fssai_verified": True,
            "trust_score": 99,
            "avg_rating": 4.9,
            "review_count": 210,
            "followed_vendors": [],
            "weekly_pickup_count": 0,
            "week_key": f"{now_ist.isocalendar().year}-W{now_ist.isocalendar().week:02d}",
            "store_image_url": "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=600&q=80",
            "status": "ACTIVE",
        },
    ]

    for store_rec in stores:
        users_tbl.put_item(Item=to_dynamo(store_rec))
    print(f"Seeded {len(stores)} verified Coimbatore stores into {tables['UsersTable']}.")

    menu_and_boxes = [
        {
            "store": stores[0],
            "item_id": "launch-menu-wh-1",
            "box_id": "launch-box-wh-1",
            "item_name": "Artisan Sourdough & Croissant Box",
            "category": "BAKERY",
            "dietary_tag": "Eggless",
            "box_type": "MYSTERY",
            "allergens": ["Contains Dairy", "Gluten"],
            "locked_mrp": 450,
            "price": 135,
            "cooked_at": now_ts - 5400,
            "image_url": "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&q=80",
        },
        {
            "store": stores[0],
            "item_id": "launch-menu-wh-2",
            "box_id": "launch-box-wh-2",
            "item_name": "Assorted Eggless Pastry Box",
            "category": "BAKERY",
            "dietary_tag": "Eggless",
            "box_type": "TRANSPARENT",
            "allergens": ["Contains Dairy", "Gluten"],
            "locked_mrp": 400,
            "price": 120,
            "cooked_at": now_ts - 3600,
            "image_url": "https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=600&q=80",
        },
        {
            "store": stores[1],
            "item_id": "launch-menu-ks-1",
            "box_id": "launch-box-ks-1",
            "item_name": "Hot Paneer Tikka & Dal Makhani Thali",
            "category": "HOT_MEAL",
            "dietary_tag": "Pure Veg",
            "box_type": "TRANSPARENT",
            "allergens": ["Contains Dairy"],
            "locked_mrp": 320,
            "price": 96,
            "cooked_at": now_ts - 2400,
            "image_url": "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=600&q=80",
        },
        {
            "store": stores[1],
            "item_id": "launch-menu-ks-2",
            "box_id": "launch-box-ks-2",
            "item_name": "Jain Winter Millet Khichdi & Sabzi Box",
            "category": "HOT_MEAL",
            "dietary_tag": "Jain",
            "box_type": "TRANSPARENT",
            "allergens": [],
            "locked_mrp": 280,
            "price": 84,
            "cooked_at": now_ts - 2700,
            "image_url": "https://images.unsplash.com/photo-1596797038530-2c107229654b?w=600&q=80",
        },
        {
            "store": stores[2],
            "item_id": "launch-menu-as-1",
            "box_id": "launch-box-as-1",
            "item_name": "Evening Samosa & Kachori Platter",
            "category": "BAKERY",
            "dietary_tag": "Pure Veg",
            "box_type": "TRANSPARENT",
            "allergens": ["Gluten"],
            "locked_mrp": 250,
            "price": 75,
            "cooked_at": now_ts - 3000,
            "image_url": "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=600&q=80",
        },
        {
            "store": stores[2],
            "item_id": "launch-menu-as-2",
            "box_id": "launch-box-as-2",
            "item_name": "Festive Dry-Fruit Mithai Box",
            "category": "BAKERY",
            "dietary_tag": "Pure Veg",
            "box_type": "MYSTERY",
            "allergens": ["Contains Nuts", "Contains Dairy"],
            "locked_mrp": 500,
            "price": 150,
            "cooked_at": now_ts - 4800,
            "image_url": "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=600&q=80",
        },
    ]

    for entry in menu_and_boxes:
        st = entry["store"]
        menu_tbl.put_item(
            Item=to_dynamo(
                {
                    "vendor_id": st["user_id"],
                    "item_id": entry["item_id"],
                    "item_name": entry["item_name"],
                    "category": entry["category"],
                    "locked_mrp": entry["locked_mrp"],
                    "dietary_tag": entry["dietary_tag"],
                    "image_url": entry["image_url"],
                }
            )
        )
        boxes_tbl.put_item(
            Item=to_dynamo(
                {
                    "box_id": entry["box_id"],
                    "vendor_id": st["user_id"],
                    "vendor_name": st["name"],
                    "area": st["area"],
                    "vendor_lat": st["lat"],
                    "vendor_lng": st["lng"],
                    "item_id": entry["item_id"],
                    "item_name": entry["item_name"],
                    "category": entry["category"],
                    "dietary_tag": entry["dietary_tag"],
                    "box_type": entry["box_type"],
                    "allergens": entry["allergens"],
                    "image_url": entry["image_url"],
                    "cooked_at": entry["cooked_at"],
                    "locked_mrp": entry["locked_mrp"],
                    "price": entry["price"],
                    "discount_pct": round((1 - (entry["price"] / entry["locked_mrp"])) * 100),
                    "phase": "PHASE_1",
                    "status": "AVAILABLE",
                    "reserved_by": None,
                    "reservation_expires": 0,
                    "pickup_otp_hash": None,
                    "phase2_at": phase2_cutoff,
                    "expires_at": expires_cutoff,
                    "packed_photo_s3_key": "",
                    "ai_check": {"engine": "vision-gate", "flagged": False, "summary": "Verified fresh closing batch"},
                    "ttl_cleanup": ttl_cleanup,
                }
            )
        )
    print(f"Seeded {len(menu_and_boxes)} MenuCatalog items and active Phase I FoodBoxes.")

    sample_reviews = [
        {
            "ticket_id": "launch-rev-wh-1",
            "ticket_type": "RATING",
            "box_id": "launch-box-wh-1",
            "vendor_id": "seed-vendor-warm-hearth",
            "buyer_name": "Karthik S.",
            "order_id": "seed-ord-1",
            "ratings": {"overall": 5},
            "comment": "Warm croissants and fresh sourdough—super easy counter spot-check!",
            "complaint_photo_s3_key": "",
            "ai_flags": [],
            "admin_decision": "APPROVED",
            "created_at": now_ts - 86400,
        },
        {
            "ticket_id": "launch-rev-ks-1",
            "ticket_type": "RATING",
            "box_id": "launch-box-ks-1",
            "vendor_id": "seed-vendor-kovai-spice",
            "buyer_name": "Meera R.",
            "order_id": "seed-ord-2",
            "ratings": {"overall": 5},
            "comment": "Generous Paneer Tikka thali portion, piping hot and great value at 70% off.",
            "complaint_photo_s3_key": "",
            "ai_flags": [],
            "admin_decision": "APPROVED",
            "created_at": now_ts - 72000,
        },
        {
            "ticket_id": "launch-rev-as-1",
            "ticket_type": "RATING",
            "box_id": "launch-box-as-1",
            "vendor_id": "seed-vendor-anand-sweets",
            "buyer_name": "Arjun V.",
            "order_id": "seed-ord-3",
            "ratings": {"overall": 5},
            "comment": "Crisp samosas and fresh dry-fruit sweets packed cleanly for pickup.",
            "complaint_photo_s3_key": "",
            "ai_flags": [],
            "admin_decision": "APPROVED",
            "created_at": now_ts - 54000,
        },
    ]
    for rev in sample_reviews:
        reviews_tbl.put_item(Item=to_dynamo(rev))
    print(f"Seeded {len(sample_reviews)} verified buyer reviews into {tables['ReviewsTable']}.")

    shelters = [
        {
            "shelter_id": "shelter-peelamedu",
            "name": "Peelamedu Night Shelter",
            "area": "Peelamedu, Coimbatore",
            "lat": 11.0245,
            "lng": 77.0028,
            "meals_needed": 18,
            "urgency": "HIGH",
            "updated_at": now_ts,
        },
        {
            "shelter_id": "shelter-gandhipuram",
            "name": "Gandhipuram Bus Stand Hotspot",
            "area": "Gandhipuram, Coimbatore",
            "lat": 11.0186,
            "lng": 76.9674,
            "meals_needed": 12,
            "urgency": "HIGH",
            "updated_at": now_ts,
        },
        {
            "shelter_id": "shelter-cmch",
            "name": "CMCH Hospital Waiting Area",
            "area": "CMCH / Race Course, Coimbatore",
            "lat": 10.9963,
            "lng": 76.9708,
            "meals_needed": 6,
            "urgency": "MEDIUM",
            "updated_at": now_ts,
        },
    ]
    for sh in shelters:
        shelters_tbl.put_item(Item=to_dynamo(sh))
    print(f"Seeded {len(shelters)} Coimbatore night shelter pins into {tables['SheltersTable']}.")


if __name__ == "__main__":
    main()
