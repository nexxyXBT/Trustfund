use anchor_lang::prelude::*;

pub const MIN_PAYMENT_INTERVAL_SECONDS: i64 = 60;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum PaymentStatus {
    Active,
    Paused,
    Cancelled,
    Completed,
}

#[account]
pub struct PaymentSchedule {
    pub owner: Pubkey,
    pub recipient: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub schedule_id: u64,
    pub amount: u64,
    pub interval_seconds: i64,
    pub next_execution_ts: i64,
    pub end_ts: i64, // 0 = no end date
    pub total_executions: u32,
    pub total_paid: u64,
    pub status: PaymentStatus,
    pub bump: u8,
}

impl PaymentSchedule {
    pub const SPACE: usize = 8  // discriminator
        + 32 // owner
        + 32 // recipient
        + 32 // mint
        + 32 // vault
        + 8  // schedule_id
        + 8  // amount
        + 8  // interval_seconds
        + 8  // next_execution_ts
        + 8  // end_ts
        + 4  // total_executions
        + 8  // total_paid
        + 1  // status
        + 1; // bump
}
