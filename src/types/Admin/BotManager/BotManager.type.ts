export interface BotFormData {
  name: string;
  currency_name: string;
  vote_link: string;
  vote_link_alternate: string;
  normal_days: number;
  weekend_days: number;
}

/** Shape returned by GET /api/admin/bot-manager */
export interface AdminBot {
  id: string;
  name: string;
  currency_name: string;
  vote_link: string | null;
  vote_link_alternate: string | null;
  normal_days: number;
  weekend_days: number;
  created_at: string;
  updated_at: string;
}