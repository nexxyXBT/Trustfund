use anchor_lang::prelude::*;

#[error_code]
pub enum TrustFundError {
    #[msg("Only the vault owner is authorized to perform this action.")]
    UnauthorizedOwner,
    #[msg("Only the designated beneficiary is authorized to claim.")]
    UnauthorizedBeneficiary,
    #[msg("Check-in interval must be at least 60 seconds.")]
    InvalidCheckInInterval,
    #[msg("Grace period must be at least 60 seconds.")]
    InvalidGracePeriod,
    #[msg("Allocation must be between 1 and 10,000 basis points (0.01% - 100%).")]
    InvalidAllocation,
    #[msg("Total beneficiary allocations cannot exceed 100% (10,000 basis points).")]
    AllocationExceedsMax,
    #[msg("Owner cannot designate themselves as a beneficiary.")]
    OwnerCannotBeBeneficiary,
    #[msg("Invalid inheritance plan state for this operation.")]
    InvalidPlanStatus,
    #[msg("Amount must be greater than zero.")]
    InvalidAmount,
    #[msg("Insufficient funds in the vault.")]
    InsufficientVaultBalance,
    #[msg("Inactivity check-in deadline has not yet passed.")]
    CheckInNotExpired,
    #[msg("Cannot initiate inactivity verification with zero beneficiaries.")]
    NoBeneficiariesConfigured,
    #[msg("Grace period has not yet elapsed.")]
    GracePeriodNotElapsed,
    #[msg("This beneficiary has already claimed their inheritance allocation.")]
    AlreadyClaimed,
    #[msg("Arithmetic overflow or underflow detected.")]
    MathOverflow,
    #[msg("Maximum number of beneficiaries reached for this plan.")]
    MaxBeneficiariesReached,
    // Recurring payment errors
    #[msg("Payment interval must be at least 60 seconds.")]
    InvalidPaymentInterval,
    #[msg("Payment schedule end timestamp must be after start timestamp.")]
    InvalidEndTimestamp,
    #[msg("Invalid payment schedule status for this operation.")]
    InvalidPaymentStatus,
    #[msg("Scheduled payment is not yet due for execution.")]
    PaymentNotDue,
    #[msg("Payment schedule has reached its configured end date.")]
    ScheduleEnded,
    #[msg("Recipient token account does not match the authorized recipient or mint.")]
    InvalidRecipientAccount,
    #[msg("Owner cannot set themselves as the recurring payment recipient.")]
    OwnerCannotBeRecipient,
}
