// The names and signatures here are what the Rust crate rustls-platform-verifier calls over JNI.
@file:Suppress("unused")

package org.rustls.platformverifier

import android.content.Context
import android.net.http.X509TrustManagerExtensions
import java.io.ByteArrayInputStream
import java.security.KeyStore
import java.security.cert.CertificateException
import java.security.cert.CertificateExpiredException
import java.security.cert.CertificateFactory
import java.security.cert.CertificateNotYetValidException
import java.security.cert.CertificateParsingException
import java.security.cert.X509Certificate
import java.util.Date
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

/** [code] is read as an int field: 0 ok, 1 no trust store, 2 expired, 3 unknown, 4 revoked, 5 bad encoding, 6 bad extension. */
class VerificationResult(@JvmField val code: Int, @JvmField val message: String? = null)

/**
 * Whom the core trusts: Android's own trust manager decides, as in every app, by the system's certificates.
 *
 * It stands in for the crate's own Kotlin half, which also downloads revocation lists over plain http and calls a good
 * certificate "revoked" when it has no OCSP address and the list cannot be had. Let's Encrypt and Google have none, and
 * this app allows no plain http, so nearly every connection failed. Android itself makes no such downloads.
 */
object CertificateVerifier {
    private val certificates = CertificateFactory.getInstance("X.509")

    private val trust: X509TrustManagerExtensions? by lazy {
        val factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
        factory.init(null as KeyStore?)
        factory.trustManagers.filterIsInstance<X509TrustManager>().firstOrNull()?.let(::X509TrustManagerExtensions)
    }

    @JvmStatic
    @Suppress("UNUSED_PARAMETER")
    fun verifyCertificateChain(
        context: Context,
        serverName: String,
        authMethod: String,
        allowedEkus: Array<String>,
        ocspResponse: ByteArray?,
        time: Long,
        certChain: Array<ByteArray>,
    ): VerificationResult {
        val chain =
            try {
                certChain.map { certificates.generateCertificate(ByteArrayInputStream(it)) as X509Certificate }
            } catch (e: CertificateException) {
                return VerificationResult(5, e.toString())
            }
        val server = chain.first()
        try {
            server.checkValidity(Date(time))
        } catch (e: CertificateExpiredException) {
            return VerificationResult(2, e.toString())
        } catch (e: CertificateNotYetValidException) {
            return VerificationResult(2, e.toString())
        }
        val uses =
            try {
                server.extendedKeyUsage
            } catch (e: CertificateParsingException) {
                return VerificationResult(6, e.toString())
            }
        if (uses != null && uses.none { it in allowedEkus }) return VerificationResult(6)
        val manager = trust ?: return VerificationResult(1)
        return try {
            manager.checkServerTrusted(chain.toTypedArray(), authMethod, serverName)
            VerificationResult(0)
        } catch (e: CertificateException) {
            VerificationResult(3, e.toString())
        }
    }
}
