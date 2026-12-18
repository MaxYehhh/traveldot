// Firebase Auth 只接受 Email 作為帳號。
// 為了支援「使用者名稱」登入，不含 @ 的輸入會被對應到保留網域的內部 Email。
// 使用 RFC 2606 保留的 .invalid 網域，確保任何寄信（例如重設密碼）都不可能送達他人。
export const USERNAME_EMAIL_DOMAIN = 'traveldot.invalid'

const USERNAME_SUFFIX = `@${USERNAME_EMAIL_DOMAIN}`

/** 將登入輸入（Email 或使用者名稱）轉為 Firebase Auth 使用的 Email */
export function toAuthEmail(identifier: string): string {
    const value = identifier.trim()
    if (value.includes('@')) return value
    return `${value.toLowerCase()}${USERNAME_SUFFIX}`
}

/** 是否為使用者名稱帳號（內部 Email） */
export function isUsernameEmail(email: string | null | undefined): boolean {
    return !!email && email.toLowerCase().endsWith(USERNAME_SUFFIX)
}

/** 從內部 Email 取回使用者名稱；一般 Email 回傳 null */
export function getUsername(email: string | null | undefined): string | null {
    if (!email || !isUsernameEmail(email)) return null
    return email.slice(0, -USERNAME_SUFFIX.length)
}

/** 畫面上顯示的使用者名稱：displayName > 使用者名稱 > Email */
export function getUserLabel(user: { displayName?: string | null; email?: string | null } | null | undefined): string {
    if (!user) return ''
    return user.displayName || getUsername(user.email) || user.email || ''
}
