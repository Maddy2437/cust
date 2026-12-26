export interface Product {
  id: string;
  category_id: string;
  slug: string;
  name: string;
  description: string;
  featured: boolean;
  status: "draft" | "published" | "archived";
  published_at: string | null;
  created_at: string;
  updated_at: string;
}
export interface ProductVariant {
  id: string;
  product_id: string;
  sku: string;
  size: string;
  color: string;
  price_paise: number;
  sale_price_paise: number | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}
export interface Category {
  id: string;
  slug: string;
  name: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}
export interface Customer {
  id: string;
  user_id: string;
  display_name: string;
  phone: string | null;
  created_at: string;
  updated_at: string;
}
export interface Address {
  id: string;
  user_id: string;
  recipient: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  region: string;
  postal_code: string;
  country: string;
  created_at: string;
  updated_at: string;
}
export interface CartItem {
  id: string;
  cart_id: string;
  variant_id: string;
  quantity: number;
  created_at: string;
  updated_at: string;
}
export interface Order {
  id: string;
  user_id: string;
  order_number: string;
  checkout_key: string;
  contact: unknown;
  shipping_address: unknown;
  currency: string;
  subtotal_paise: number;
  discount_paise: number;
  shipping_paise: number;
  tax_paise: number;
  total_paise: number;
  status:
    | "pending_payment"
    | "confirmed"
    | "processing"
    | "shipped"
    | "delivered"
    | "cancelled";
  created_at: string;
  updated_at: string;
}
export interface OrderItem {
  id: string;
  order_id: string;
  variant_id: string;
  sku: string;
  name: string;
  size: string;
  color: string;
  quantity: number;
  unit_price_paise: number;
  discount_paise: number;
  tax_paise: number;
  created_at: string;
  updated_at: string;
}
export interface Payment {
  id: string;
  order_id: string;
  attempt_no: number;
  method: "online" | "cod";
  amount_paise: number;
  currency: string;
  provider_order_id: string | null;
  provider_payment_id: string | null;
  status:
    | "pending"
    | "authorized"
    | "captured"
    | "failed"
    | "pending_collection"
    | "collected"
    | "cancelled";
  created_at: string;
  updated_at: string;
}
export interface Delivery {
  id: string;
  order_id: string;
  courier: string | null;
  awb: string | null;
  dispatch_at: string | null;
  estimated_delivery_date: string | null;
  delivered_at: string | null;
  customer_note: string | null;
  status: "pending" | "dispatched" | "delivered" | "returned";
  created_at: string;
  updated_at: string;
}
export interface Inventory {
  id: string;
  variant_id: string;
  on_hand: number;
  reserved: number;
  low_stock_threshold: number;
  created_at: string;
  updated_at: string;
}
