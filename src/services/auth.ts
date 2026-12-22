import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut as firebaseSignOut,
    sendPasswordResetEmail,
    updateProfile,
    User,
    UserCredential
} from "firebase/auth";
import { auth } from "./firebase";
import { toAuthEmail, isUsernameEmail } from "@/lib/authIdentifier";

export const signUp = async (email: string, password: string): Promise<UserCredential> => {
    try {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        return userCredential;
    } catch (error) {
        const code = (error as { code?: string }).code;
        if (code === 'auth/email-already-in-use') {
            throw new Error('此 Email 已被使用,請使用其他 Email 或登入');
        }
        if (code === 'auth/weak-password') {
            throw new Error('密碼強度不足');
        }
        throw error;
    }
};

/** identifier 可為 Email 或使用者名稱 */
export const signIn = async (identifier: string, password: string): Promise<UserCredential> => {
    try {
        const userCredential = await signInWithEmailAndPassword(auth, toAuthEmail(identifier), password);
        return userCredential;
    } catch (error) {
        const code = (error as { code?: string }).code;
        if (code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential' || code === 'auth/invalid-email') {
            throw new Error('帳號或密碼錯誤');
        }
        throw error;
    }
};

export const signOut = async (): Promise<void> => {
    await firebaseSignOut(auth);
};

export const resetPassword = async (email: string): Promise<void> => {
    const authEmail = toAuthEmail(email);
    if (isUsernameEmail(authEmail)) {
        throw new Error('使用者名稱帳號無法以 Email 重設密碼');
    }
    await sendPasswordResetEmail(auth, authEmail);
};

export const updateUserProfile = async (
    user: User,
    updates: { displayName?: string; photoURL?: string }
): Promise<void> => {
    await updateProfile(user, updates);
};
