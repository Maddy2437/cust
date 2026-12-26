export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2";
  };
  public: {
    Tables: {
      addresses: {
        Row: {
          city: string;
          country: string;
          created_at: string;
          id: string;
          is_default: boolean;
          landmark: string | null;
          line1: string;
          line2: string | null;
          phone: string;
          postal_code: string;
          recipient: string;
          region: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          city: string;
          country: string;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          landmark?: string | null;
          line1: string;
          line2?: string | null;
          phone: string;
          postal_code: string;
          recipient: string;
          region: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          city?: string;
          country?: string;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          landmark?: string | null;
          line1?: string;
          line2?: string | null;
          phone?: string;
          postal_code?: string;
          recipient?: string;
          region?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      cart_items: {
        Row: {
          added_price_paise: number | null;
          cart_id: string;
          created_at: string;
          id: string;
          quantity: number;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_price_paise?: number | null;
          cart_id: string;
          created_at?: string;
          id?: string;
          quantity: number;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          added_price_paise?: number | null;
          cart_id?: string;
          created_at?: string;
          id?: string;
          quantity?: number;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cart_items_cart_id_fkey";
            columns: ["cart_id"];
            isOneToOne: false;
            referencedRelation: "carts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cart_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      carts: {
        Row: {
          created_at: string;
          id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          active: boolean;
          created_at: string;
          id: string;
          name: string;
          slug: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          id?: string;
          name: string;
          slug: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          id?: string;
          name?: string;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      coupon_redemptions: {
        Row: {
          coupon_id: string;
          created_at: string;
          discount_paise: number;
          id: string;
          order_id: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          coupon_id: string;
          created_at?: string;
          discount_paise: number;
          id?: string;
          order_id: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          coupon_id?: string;
          created_at?: string;
          discount_paise?: number;
          id?: string;
          order_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "coupon_redemptions_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "coupon_redemptions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      coupons: {
        Row: {
          basis_points: number | null;
          code: string;
          created_at: string;
          enabled: boolean;
          ends_at: string;
          fixed_paise: number | null;
          id: string;
          max_uses: number | null;
          min_paise: number;
          per_user: number | null;
          starts_at: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          basis_points?: number | null;
          code: string;
          created_at?: string;
          enabled?: boolean;
          ends_at: string;
          fixed_paise?: number | null;
          id?: string;
          max_uses?: number | null;
          min_paise: number;
          per_user?: number | null;
          starts_at: string;
          updated_at?: string;
        };
        Update: {
          basis_points?: number | null;
          code?: string;
          created_at?: string;
          enabled?: boolean;
          ends_at?: string;
          fixed_paise?: number | null;
          id?: string;
          max_uses?: number | null;
          min_paise?: number;
          per_user?: number | null;
          starts_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      inventory: {
        Row: {
          created_at: string;
          id: string;
          low_stock_threshold: number;
          on_hand: number;
          reserved: number;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          low_stock_threshold?: number;
          on_hand?: number;
          reserved?: number;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          low_stock_threshold?: number;
          on_hand?: number;
          reserved?: number;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: true;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_movements: {
        Row: {
          actor_id: string | null;
          created_at: string;
          delta_on_hand: number;
          delta_reserved: number;
          id: string;
          operation_key: string;
          order_id: string | null;
          reason: string;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          delta_on_hand: number;
          delta_reserved: number;
          id?: string;
          operation_key: string;
          order_id?: string | null;
          reason: string;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          delta_on_hand?: number;
          delta_reserved?: number;
          id?: string;
          operation_key?: string;
          order_id?: string | null;
          reason?: string;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_movements_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_reservations: {
        Row: {
          created_at: string;
          expires_at: string;
          id: string;
          order_id: string;
          quantity: number;
          status: string;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at: string;
          id?: string;
          order_id: string;
          quantity: number;
          status: string;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          id?: string;
          order_id?: string;
          quantity?: number;
          status?: string;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_reservations_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_reservations_order_id_variant_id_fkey";
            columns: ["order_id", "variant_id"];
            isOneToOne: true;
            referencedRelation: "order_items";
            referencedColumns: ["order_id", "variant_id"];
          },
          {
            foreignKeyName: "inventory_reservations_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      order_items: {
        Row: {
          color: string;
          created_at: string;
          discount_paise: number;
          id: string;
          line_subtotal_paise: number | null;
          name: string;
          order_id: string;
          product_id: string;
          quantity: number;
          size: string;
          sku: string;
          tax_paise: number;
          unit_price_paise: number;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          color: string;
          created_at?: string;
          discount_paise: number;
          id?: string;
          line_subtotal_paise?: never;
          name: string;
          order_id: string;
          product_id: string;
          quantity: number;
          size: string;
          sku: string;
          tax_paise: number;
          unit_price_paise: number;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          discount_paise?: number;
          id?: string;
          line_subtotal_paise?: never;
          name?: string;
          order_id?: string;
          product_id?: string;
          quantity?: number;
          size?: string;
          sku?: string;
          tax_paise?: number;
          unit_price_paise?: number;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      order_status_history: {
        Row: {
          created_at: string;
          customer_note: string | null;
          from_status: string | null;
          id: string;
          order_id: string;
          to_status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          customer_note?: string | null;
          from_status?: string | null;
          id?: string;
          order_id: string;
          to_status: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          customer_note?: string | null;
          from_status?: string | null;
          id?: string;
          order_id?: string;
          to_status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_status_history_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          fulfillment_version: number;
          payment_fee_paise: number;
          payment_method: string | null;
          payment_mode: string | null;
          checkout_digest: string | null;
          checkout_key: string;
          contact: NonNullable<Json>;
          created_at: string;
          currency: string;
          discount_paise: number;
          id: string;
          order_number: string;
          reservation_expires_at: string | null;
          shipping_address: NonNullable<Json>;
          shipping_paise: number;
          status: string;
          subtotal_paise: number;
          tax_paise: number;
          total_paise: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          fulfillment_version?: number;
          payment_fee_paise?: number;
          payment_method?: string | null;
          payment_mode?: string | null;
          checkout_digest?: string | null;
          checkout_key: string;
          contact: NonNullable<Json>;
          created_at?: string;
          currency: string;
          discount_paise: number;
          id?: string;
          order_number: string;
          reservation_expires_at?: string | null;
          shipping_address: NonNullable<Json>;
          shipping_paise: number;
          status: string;
          subtotal_paise: number;
          tax_paise: number;
          total_paise: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          fulfillment_version?: number;
          payment_fee_paise?: number;
          payment_method?: string | null;
          payment_mode?: string | null;
          checkout_digest?: string | null;
          checkout_key?: string;
          contact?: NonNullable<Json>;
          created_at?: string;
          currency?: string;
          discount_paise?: number;
          id?: string;
          order_number?: string;
          reservation_expires_at?: string | null;
          shipping_address?: NonNullable<Json>;
          shipping_paise?: number;
          status?: string;
          subtotal_paise?: number;
          tax_paise?: number;
          total_paise?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          gateway_mode: string | null;
          gateway_receipt: string | null;
          review_required: boolean;
          amount_paise: number;
          attempt_no: number;
          created_at: string;
          currency: string;
          id: string;
          method: string;
          order_id: string;
          provider_order_id: string | null;
          provider_payment_id: string | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          gateway_mode?: string | null;
          gateway_receipt?: string | null;
          review_required?: boolean;
          amount_paise: number;
          attempt_no: number;
          created_at?: string;
          currency: string;
          id?: string;
          method: string;
          order_id: string;
          provider_order_id?: string | null;
          provider_payment_id?: string | null;
          status: string;
          updated_at?: string;
        };
        Update: {
          gateway_mode?: string | null;
          gateway_receipt?: string | null;
          review_required?: boolean;
          amount_paise?: number;
          attempt_no?: number;
          created_at?: string;
          currency?: string;
          id?: string;
          method?: string;
          order_id?: string;
          provider_order_id?: string | null;
          provider_payment_id?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      product_images: {
        Row: {
          alt_text: string;
          created_at: string;
          id: string;
          object_path: string;
          position: number;
          product_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          alt_text: string;
          created_at?: string;
          id?: string;
          object_path: string;
          position: number;
          product_id: string;
          updated_at?: string;
        };
        Update: {
          alt_text?: string;
          created_at?: string;
          id?: string;
          object_path?: string;
          position?: number;
          product_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      product_variants: {
        Row: {
          active: boolean;
          color: string;
          created_at: string;
          id: string;
          price_paise: number;
          product_id: string;
          sale_price_paise: number | null;
          size: string;
          sku: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          color: string;
          created_at?: string;
          id?: string;
          price_paise: number;
          product_id: string;
          sale_price_paise?: number | null;
          size: string;
          sku: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          color?: string;
          created_at?: string;
          id?: string;
          price_paise?: number;
          product_id?: string;
          sale_price_paise?: number | null;
          size?: string;
          sku?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          category_id: string;
          created_at: string;
          description: string;
          featured: boolean;
          id: string;
          name: string;
          published_at: string | null;
          slug: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          created_at?: string;
          description: string;
          featured?: boolean;
          id?: string;
          name: string;
          published_at?: string | null;
          slug: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          category_id?: string;
          created_at?: string;
          description?: string;
          featured?: boolean;
          id?: string;
          name?: string;
          published_at?: string | null;
          slug?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string;
          id: string;
          phone: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name: string;
          id?: string;
          phone?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          id?: string;
          phone?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      refunds: {
        Row: {
          amount_paise: number;
          created_at: string;
          id: string;
          operation_key: string;
          payment_id: string;
          provider_refund_id: string | null;
          reason: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          created_at?: string;
          id?: string;
          operation_key: string;
          payment_id: string;
          provider_refund_id?: string | null;
          reason: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          amount_paise?: number;
          created_at?: string;
          id?: string;
          operation_key?: string;
          payment_id?: string;
          provider_refund_id?: string | null;
          reason?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "refunds_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
        ];
      };
      return_requests: {
        Row: {
          created_at: string;
          id: string;
          order_id: string;
          order_item_id: string;
          quantity: number;
          reason: string;
          resolution: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          order_id: string;
          order_item_id: string;
          quantity: number;
          reason: string;
          resolution: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          order_id?: string;
          order_item_id?: string;
          quantity?: number;
          reason?: string;
          resolution?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "return_requests_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "return_requests_order_id_order_item_id_fkey";
            columns: ["order_id", "order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_items";
            referencedColumns: ["order_id", "id"];
          },
        ];
      };
      reviews: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          order_item_id: string;
          product_id: string;
          rating: number;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          id?: string;
          order_item_id: string;
          product_id: string;
          rating: number;
          status: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          order_item_id?: string;
          product_id?: string;
          rating?: number;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reviews_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reviews_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      shipments: {
        Row: {
          tracking_url: string | null;
          awb: string | null;
          courier: string | null;
          created_at: string;
          customer_note: string | null;
          delivered_at: string | null;
          dispatch_at: string | null;
          estimated_delivery_date: string | null;
          id: string;
          order_id: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          tracking_url?: string | null;
          awb?: string | null;
          courier?: string | null;
          created_at?: string;
          customer_note?: string | null;
          delivered_at?: string | null;
          dispatch_at?: string | null;
          estimated_delivery_date?: string | null;
          id?: string;
          order_id: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          tracking_url?: string | null;
          awb?: string | null;
          courier?: string | null;
          created_at?: string;
          customer_note?: string | null;
          delivered_at?: string | null;
          dispatch_at?: string | null;
          estimated_delivery_date?: string | null;
          id?: string;
          order_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shipments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      store_settings: {
        Row: {
          created_at: string;
          id: string;
          setting_key: string;
          updated_at: string;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          setting_key: string;
          updated_at?: string;
          value: NonNullable<Json>;
        };
        Update: {
          created_at?: string;
          id?: string;
          setting_key?: string;
          updated_at?: string;
          value?: NonNullable<Json>;
        };
        Relationships: [];
      };
      wishlist_items: {
        Row: {
          created_at: string;
          id: string;
          product_id: string;
          updated_at: string;
          wishlist_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          product_id: string;
          updated_at?: string;
          wishlist_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          product_id?: string;
          updated_at?: string;
          wishlist_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wishlist_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wishlist_items_wishlist_id_fkey";
            columns: ["wishlist_id"];
            isOneToOne: false;
            referencedRelation: "wishlists";
            referencedColumns: ["id"];
          },
        ];
      };
      wishlists: {
        Row: {
          created_at: string;
          id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_order_metrics: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_orders: {
        Args: { p_filters: Json; p_limit?: number; p_offset?: number };
        Returns: Json;
      };
      admin_order_detail: { Args: { p_order: string }; Returns: Json };
      admin_fulfillment_update: {
        Args: {
          p_order: string;
          p_operation: string;
          p_version: number;
          p_updated_at: string;
          p_action: string;
          p_payload: Json;
        };
        Returns: Json;
      };
      payment_methods: { Args: Record<PropertyKey, never>; Returns: Json };
      payment_checkout_quote: {
        Args: {
          p_method: string;
          p_address_id?: string;
          p_guest_address?: Json;
        };
        Returns: Json;
      };
      create_payment_checkout: {
        Args: {
          p_key: string;
          p_digest: string;
          p_method: string;
          p_address_id?: string;
          p_guest_address?: Json;
        };
        Returns: Json;
      };

      collect_cod: { Args: { p_number: string }; Returns: Json };
      begin_gateway: {
        Args: {
          p_uid: string;
          p_guest: boolean;
          p_number: string;
          p_mode: string;
        };
        Returns: Json;
      };
      gateway_context: {
        Args: { p_uid: string; p_guest: boolean; p_number: string };
        Returns: Json;
      };
      attach_gateway: {
        Args: {
          p_uid: string;
          p_guest: boolean;
          p_receipt: string;
          p_gateway_order: string;
          p_amount: number;
          p_currency: string;
          p_mode: string;
        };
        Returns: Json;
      };
      apply_gateway_event: {
        Args: {
          p_event: string;
          p_hash: string;
          p_receipt: string;
          p_gateway_order: string;
          p_gateway_payment: string;
          p_amount: number;
          p_currency: string;
          p_status: string;
          p_mode: string;
          p_uid?: string;
        };
        Returns: Json;
      };
      adjust_stock: {
        Args: { delta: number; note: string; operation: string; v: string };
        Returns: undefined;
      };
      admin_access: { Args: Record<PropertyKey, never>; Returns: boolean };
      cancel_checkout: { Args: { p_number: string }; Returns: Json };
      change_address: {
        Args: {
          p_action: string;
          p_address?: Json;
          p_default?: boolean;
          p_id?: string;
        };
        Returns: Json;
      };
      checkout_quote: {
        Args: { p_address_id?: string; p_guest_address?: Json };
        Returns: Json;
      };
      claim_guest_transfer: { Args: { p_token: string }; Returns: Json };
      create_checkout: {
        Args: {
          p_address_id?: string;
          p_digest: string;
          p_guest_address?: Json;
          p_key: string;
        };
        Returns: Json;
      };
      customer_addresses: { Args: Record<PropertyKey, never>; Returns: Json };
      customer_order: { Args: { p_number: string }; Returns: Json };
      customer_orders: {
        Args: { p_limit?: number; p_offset?: number };
        Returns: Json;
      };
      lookup_checkout: { Args: { p_key: string }; Returns: Json };
      prepare_guest_transfer: { Args: { p_email: string }; Returns: string };
      shopping_change: {
        Args: {
          p_action: string;
          p_product?: string;
          p_quantity?: number;
          p_variant?: string;
        };
        Returns: undefined;
      };
      shopping_state: { Args: Record<PropertyKey, never>; Returns: Json };
      store_overview: {
        Args: Record<PropertyKey, never>;
        Returns: {
          active_categories: number;
          active_variants: number;
          available_units: number;
          gross_collected_paise: string;
          low_stock_variants: number;
          pending_orders: number;
          products_total: number;
          published_products: number;
          refunded_paise: string;
          total_orders: number;
        }[];
      };
      storefront_catalog: {
        Args: {
          p_category?: string;
          p_color?: string;
          p_exclude_slug?: string;
          p_featured?: boolean;
          p_limit?: number;
          p_max_paise?: number;
          p_min_paise?: number;
          p_offset?: number;
          p_search?: string;
          p_size?: string;
          p_sort?: string;
        };
        Returns: {
          category_name: string;
          category_slug: string;
          effective_price_paise: number;
          featured: boolean;
          image_alt: string;
          image_path: string;
          name: string;
          price_varies: boolean;
          product_id: string;
          published_at: string;
          regular_price_paise: number;
          slug: string;
        }[];
      };
      storefront_options: {
        Args: { p_category?: string };
        Returns: {
          kind: string;
          value: string;
        }[];
      };
      storefront_variants: {
        Args: { p_slug: string };
        Returns: {
          color: string;
          price_paise: number;
          quantity_limit: number;
          sale_price_paise: number;
          size: string;
          sku: string;
          variant_id: string;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
