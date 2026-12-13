const { withAppBuildGradle } = require('expo/config-plugins')

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents
    if (contents.includes('verdict-signing.properties')) {
      return mod
    }

    const releaseSigningSnippet = `        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
        release {
            def signingPropsFile = new File(System.getProperty("user.home"), ".android/verdict-signing.properties")
            if (signingPropsFile.exists()) {
                def props = new Properties()
                signingPropsFile.withInputStream { props.load(it) }
                storeFile file(props['storeFile'])
                storePassword props['storePassword']
                keyAlias props['keyAlias']
                keyPassword props['keyPassword']
            }
        }`

    contents = contents.replace(
      `        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }`,
      releaseSigningSnippet,
    )

    contents = contents.replace(
      `        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug`,
      `        release {
            def verdictSigningPropsFile = new File(System.getProperty("user.home"), ".android/verdict-signing.properties")
            signingConfig verdictSigningPropsFile.exists() ? signingConfigs.release : signingConfigs.debug`,
    )

    mod.modResults.contents = contents
    return mod
  })
}
