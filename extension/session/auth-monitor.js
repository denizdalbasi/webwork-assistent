(() => {
    "use strict";

    const SOURCE = "wwlp-auth-monitor";

    // Only monitor requests made to the current WeBWorK origin.
    function isSameOrigin(url) {
        try {
            return new URL(url, location.href).origin === location.origin;
        } catch {
            return false;
        }
    }

    function looksLikeAuthenticationFailure(status, responseUrl, body) {
        // Explicit HTTP authentication/authorization failures.
        if (status === 401 || status === 403) {
            return true;
        }

        // A request may have been redirected to a login page.
        if (responseUrl && /\/login(?:[/?#]|$)/i.test(responseUrl)) {
            return true;
        }

        if (typeof body !== "string") {
            return false;
        }

        const text = body.toLowerCase();

        const timeoutMessage =
            text.includes("your session has timed out") ||
            text.includes("session has expired") ||
            text.includes("timed out due to inactivity");

        // Look for a login form, rather than just any password field.
        const loginForm =
            /<form[^>]*(?:action=["'][^"']*login|id=["'][^"']*login|class=["'][^"']*login)/i.test(body) ||
            (
                /type=["']password["']/i.test(body) &&
                /log\s*in|login|sign\s*in/i.test(text)
            );

        return timeoutMessage || loginForm;
    }

    function reportFailure(url, status, responseUrl) {
        window.postMessage({
            source: SOURCE,
            type: "AUTH_FAILURE",
            url,
            status,
            responseUrl
        }, location.origin);
    }

    // ==========================================
    // MONITOR FETCH
    // ==========================================

    const originalFetch = window.fetch;

    window.fetch = async function (...args) {
        const requestUrl =
            args[0] instanceof Request
                ? args[0].url
                : String(args[0]);

        const shouldMonitor = isSameOrigin(requestUrl);

        const response = await originalFetch.apply(this, args);

        if (shouldMonitor) {
            const responseUrl = response.url || requestUrl;

            if (
                response.status === 401 ||
                response.status === 403 ||
                response.redirected
            ) {
                if (
                    looksLikeAuthenticationFailure(
                        response.status,
                        responseUrl,
                        ""
                    )
                ) {
                    reportFailure(
                        requestUrl,
                        response.status,
                        responseUrl
                    );
                } else if (
                    response.status === 401 ||
                    response.status === 403
                ) {
                    reportFailure(
                        requestUrl,
                        response.status,
                        responseUrl
                    );
                }
            } else {
                // Some WeBWorK authentication failures return a
                // login page with HTTP status 200.
                const contentType =
                    response.headers.get("content-type") || "";

                if (contentType.includes("text/html")) {
                    response.clone().text().then(body => {
                        if (
                            looksLikeAuthenticationFailure(
                                response.status,
                                responseUrl,
                                body
                            )
                        ) {
                            reportFailure(
                                requestUrl,
                                response.status,
                                responseUrl
                            );
                        }
                    }).catch(() => {
                        // Ignore unreadable response bodies.
                    });
                }
            }
        }

        return response;
    };

    // ==========================================
    // MONITOR XMLHttpRequest
    // ==========================================

    const originalOpen = XMLHttpRequest.prototype.open;

    XMLHttpRequest.prototype.open = function (
        method,
        url,
        ...rest
    ) {
        this._wwlpRequestUrl = String(url);
        this._wwlpShouldMonitor = isSameOrigin(url);

        return originalOpen.call(this, method, url, ...rest);
    };

    const originalSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.send = function (...args) {
        if (this._wwlpShouldMonitor) {
            this.addEventListener("load", function () {
                const responseUrl =
                    this.responseURL || this._wwlpRequestUrl;

                let body = "";

                try {
                    if (
                        this.responseType === "" ||
                        this.responseType === "text"
                    ) {
                        body = this.responseText;
                    }
                } catch {
                    // Some response types do not expose responseText.
                }

                if (
                    looksLikeAuthenticationFailure(
                        this.status,
                        responseUrl,
                        body
                    )
                ) {
                    reportFailure(
                        this._wwlpRequestUrl,
                        this.status,
                        responseUrl
                    );
                }
            });
        }

        return originalSend.apply(this, args);
    };

    console.log("[WeBWorK Protection] Authentication monitoring active.");

})();