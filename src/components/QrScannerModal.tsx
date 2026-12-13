import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Haptics from 'expo-haptics'
import * as Linking from 'expo-linking'
import { Flashlight, FlashlightOff, ScanLine, X } from 'lucide-react-native'
import { useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { extractSolanaMintFromQrOrText } from '@/lib/verdict-api'
import { VERDICT_COLORS, VERDICT_FONTS } from '@/theme/tokens'

export function QrScannerModal({
  visible,
  onClose,
  onScannedMint,
}: {
  visible: boolean
  onClose: () => void
  onScannedMint: (mint: string) => void
}) {
  const insets = useSafeAreaInsets()
  const [permission, requestPermission] = useCameraPermissions()
  const [torch, setTorch] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)
  const [locked, setLocked] = useState(false)

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (locked) return
    const mint = extractSolanaMintFromQrOrText(data)
    if (!mint) {
      setScanError('QR does not contain a Solana token mint or Explorer URL.')
      return
    }
    setLocked(true)
    setScanError(null)
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
    onScannedMint(mint)
    setTimeout(() => setLocked(false), 1200)
  }

  const handleClose = () => {
    setTorch(false)
    setScanError(null)
    setLocked(false)
    onClose()
  }

  return (
    <Modal animationType="slide" onRequestClose={handleClose} transparent={false} visible={visible}>
      <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={styles.topBar}>
          <Pressable
            accessibilityLabel="Close scanner"
            accessibilityRole="button"
            onPress={handleClose}
            style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.7 }]}
          >
            <X color={VERDICT_COLORS.textPrimary} size={22} />
          </Pressable>
          <Text style={styles.headerTitle}>Scan Token QR</Text>
          <Pressable
            accessibilityLabel="Toggle flashlight"
            accessibilityRole="button"
            onPress={() => setTorch((t) => !t)}
            style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.7 }]}
          >
            {torch ? (
              <Flashlight color={VERDICT_COLORS.warn} size={20} />
            ) : (
              <FlashlightOff color={VERDICT_COLORS.textSecondary} size={20} />
            )}
          </Pressable>
        </View>

        {!permission ? (
          <View style={styles.centerBox}>
            <Text style={styles.infoText}>Checking camera permissions...</Text>
          </View>
        ) : !permission.granted ? (
          <View style={styles.centerBox}>
            <ScanLine color={VERDICT_COLORS.accentText} size={40} />
            <Text style={styles.permTitle}>Camera access required</Text>
            <Text style={styles.infoText}>
              Point your Seeker camera at any Solana Pay QR, Jupiter swap link, Solscan QR, or raw token address.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (permission.canAskAgain) {
                  void requestPermission()
                } else {
                  void Linking.openSettings()
                }
              }}
              style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressedBtn]}
            >
              <Text style={styles.primaryBtnLabel}>
                {permission.canAskAgain ? 'Grant Camera Permission' : 'Open Android Settings'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              enableTorch={torch}
              facing="back"
              onBarcodeScanned={handleBarcodeScanned}
              style={StyleSheet.absoluteFill}
            />
            <View pointerEvents="none" style={styles.overlay}>
              <View style={styles.reticle}>
                <View style={[styles.corner, styles.tl]} />
                <View style={[styles.corner, styles.tr]} />
                <View style={[styles.corner, styles.bl]} />
                <View style={[styles.corner, styles.br]} />
              </View>
              <View style={styles.captionPill}>
                <Text style={styles.captionText}>
                  {scanError ?? 'Align any Solana token, Solscan, Jupiter, or Solana Pay QR'}
                </Text>
              </View>
            </View>
          </View>
        )}
      </View>
    </Modal>
  )
}

const CORNER_SIZE = 28
const CORNER_BORDER = 4

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: VERDICT_COLORS.bgCanvas,
  },
  topBar: {
    height: 60,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: VERDICT_COLORS.borderHairline,
  },
  iconBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
  },
  headerTitle: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 17,
    color: VERDICT_COLORS.textPrimary,
  },
  centerBox: {
    flex: 1,
    paddingHorizontal: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  permTitle: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 20,
    color: VERDICT_COLORS.textPrimary,
    textAlign: 'center',
  },
  infoText: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 14,
    lineHeight: 21,
    color: VERDICT_COLORS.textSecondary,
    textAlign: 'center',
  },
  primaryBtn: {
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  pressedBtn: {
    transform: [{ scale: 0.97 }],
    backgroundColor: VERDICT_COLORS.accentPressed,
  },
  primaryBtnLabel: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 15,
    color: '#FFFFFF',
  },
  cameraWrap: {
    flex: 1,
    position: 'relative',
  },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  reticle: {
    width: 240,
    height: 240,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: VERDICT_COLORS.accent,
  },
  tl: { top: 0, left: 0, borderTopWidth: CORNER_BORDER, borderLeftWidth: CORNER_BORDER, borderTopLeftRadius: 8 },
  tr: { top: 0, right: 0, borderTopWidth: CORNER_BORDER, borderRightWidth: CORNER_BORDER, borderTopRightRadius: 8 },
  bl: { bottom: 0, left: 0, borderBottomWidth: CORNER_BORDER, borderLeftWidth: CORNER_BORDER, borderBottomLeftRadius: 8 },
  br: { bottom: 0, right: 0, borderBottomWidth: CORNER_BORDER, borderRightWidth: CORNER_BORDER, borderBottomRightRadius: 8 },
  captionPill: {
    marginTop: 28,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(9, 9, 11, 0.86)',
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
  },
  captionText: {
    fontFamily: VERDICT_FONTS.sansMedium,
    fontSize: 13,
    color: VERDICT_COLORS.textPrimary,
    textAlign: 'center',
  },
})
