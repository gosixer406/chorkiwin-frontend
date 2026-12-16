import { createSlice } from "@reduxjs/toolkit";
import { clearSession, readSession, writeSession } from './api';

const savedSession = readSession();

// A new id each time the player signs in (not on a page reload or a token
// refresh): "Close" on a login popup hides it for this login only.
const LOGIN_ID_KEY = 'velki_login_id';
export function currentLoginId() {
    try {
        return localStorage.getItem(LOGIN_ID_KEY) || '';
    } catch {
        return '';
    }
}
function startNewLogin() {
    try {
        localStorage.setItem(LOGIN_ID_KEY, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    } catch {
        // Storage blocked: popups closed with Close show again next time.
    }
}

const Auth = createSlice({
    name: 'auth',
    initialState: {
        isLoggedIn: Boolean(savedSession.accessToken),
        initialized: !savedSession.accessToken,
        user: savedSession.user || null,
        accessToken: savedSession.accessToken || null,
        refreshToken: savedSession.refreshToken || null,
        // True right after the player signs in (not when a page opens on a
        // saved session): the header shows its loader for that first balance.
        freshLogin: false,
    },
    reducers: {
        toggleLogin(state, action) {
            state.isLoggedIn = action.payload;
        },
        setSession(state, action) {
            const { user, accessToken, refreshToken } = action.payload;
            state.isLoggedIn = true;
            state.initialized = true;
            state.user = user;
            state.accessToken = accessToken;
            state.refreshToken = refreshToken;
            state.freshLogin = true;
            startNewLogin();
            writeSession({ user, accessToken, refreshToken });
        },
        loginBalanceShown(state) {
            state.freshLogin = false;
        },
        setUser(state, action) {
            const latestSession = readSession();
            state.user = action.payload;
            state.isLoggedIn = true;
            state.initialized = true;
            state.accessToken = latestSession.accessToken || state.accessToken;
            state.refreshToken = latestSession.refreshToken || state.refreshToken;
            writeSession({
                user: action.payload,
                accessToken: state.accessToken,
                refreshToken: state.refreshToken,
            });
        },
        setWallet(state, action) {
            if (!state.user) return;
            state.user = {
                ...state.user,
                wallet: {
                    ...(state.user.wallet || {}),
                    ...(action.payload || {}),
                },
            };
            writeSession({
                user: state.user,
                accessToken: state.accessToken,
                refreshToken: state.refreshToken,
            });
        },
        finishAuth(state) {
            state.initialized = true;
        },
        logout(state) {
            state.isLoggedIn = false;
            state.freshLogin = false;
            state.initialized = true;
            state.user = null;
            state.accessToken = null;
            state.refreshToken = null;
            clearSession();
        },
    }
})
export const { toggleLogin, setSession, loginBalanceShown, setUser, setWallet, finishAuth, logout } = Auth.actions;
export default Auth.reducer;
