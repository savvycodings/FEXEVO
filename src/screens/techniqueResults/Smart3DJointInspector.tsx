import { useContext, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { ThemeContext } from '../../context'
import { UI } from '../../components/ui'

export type InspectorRole = 'player' | 'ideal'
export type Inspection = { role: InspectorRole; bone: string } | null
export type JointStatus = 'visible' | 'hidden' | 'outside' | 'unavailable'
const core = [
  ['Hips', 'Pelvis'], ['Spine', 'Lower spine'], ['Spine1', 'Mid-spine'],
  ['Chest', 'Chest'], ['Neck', 'Neck'], ['Head', 'Head base'],
]
const limb = [
  ['Shoulder', 'collarbone'], ['UpperArm', 'shoulder'], ['LowerArm', 'elbow'], ['Hand', 'wrist'],
  ['UpperLeg', 'hip'], ['LowerLeg', 'knee'], ['Foot', 'ankle'], ['ToeBase', 'toe base'],
]
export const nativeJoints = [
  ...core.map(([bone, label]) => ({ bone: bone!, label: label! })),
  ...['Right', 'Left'].flatMap(side => limb.map(([bone, label]) => ({ bone: side+bone, label: side+' '+label }))),
]
export function Smart3DJointInspector({value, status, onChange}: {
  value: Inspection; status: JointStatus; onChange: (selection: Inspection) => void
}) {
  const { t } = useTranslation()
  const { theme } = useContext(ThemeContext)
  const [open, setOpen] = useState(false)
  const [role, setRole] = useState<InspectorRole>('player')
  const label = (id: string, english: string) => t('analysis.smart3dInspector.'+id, { defaultValue: english })
  const roleName = (r: InspectorRole) => r==='ideal' ? t('analysis.idealForm') : t('analysis.yourShot')
  const title = label('title','Inspect joint')
  const statusLabels = { hidden:'Hidden at this angle', outside:'Outside this view', unavailable:'Joint data unavailable for this view', visible:'' }
  const chosen = nativeJoints.find(j => j.bone===value?.bone)
  const action = value && chosen ? roleName(value.role)+' · '+label(chosen.bone, chosen.label) : title
  const baseText = [styles.text, { fontFamily: theme.mediumFont }]
  return (
    <View style={styles.area}>
      <Pressable accessibilityRole="button" accessibilityLabel={title} testID="smart3d-live-inspector"
        style={styles.trigger} onPress={() => {setRole(value?.role ?? 'player');setOpen(true)}}>
        <Text style={baseText}>{action}</Text>
      </Pressable>
      {value && status!=='visible' ? <Text style={styles.hint}>{label(status,statusLabels[status])}</Text> : null}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet} accessibilityViewIsModal>
            <Text accessibilityRole="header" style={[styles.heading,{fontFamily:theme.mediumFont}]}>{title}</Text>
            <View style={styles.choices}>
              {(['player','ideal'] as const).map(r=>(
                <Pressable key={r} accessibilityRole="radio" accessibilityState={{ checked: r===role }}
                  style={[styles.choice,r===role&&styles.active]} onPress={()=>setRole(r)}>
                  <Text style={baseText}>{roleName(r)}</Text>
                </Pressable>
              ))}
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.options}>
              {nativeJoints.map(j=>{
                const selected=value?.bone===j.bone && role===value.role
                return <Pressable key={j.bone} testID={'smart3d-live-joint-'+j.bone} accessibilityRole="radio"
                  accessibilityState={{checked:selected}} style={[styles.option,selected&&styles.active]}
                  onPress={()=>{onChange({role,bone:j.bone});setOpen(false)}}>
                  <Text style={baseText}>{label(j.bone,j.label)}</Text>
                </Pressable>
              })}
            </ScrollView>
            <View style={styles.footer}>
              <Pressable accessibilityRole="button" style={styles.choice} onPress={()=>{onChange(null);setOpen(false)}}>
                <Text style={baseText}>{label('clear','Clear marker')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.choice} onPress={()=>setOpen(false)}>
                <Text style={baseText}>{label('close','Close')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  )
}
const styles=StyleSheet.create({
  area:{alignItems:'center', paddingHorizontal:8},
  trigger:{minHeight:36, paddingHorizontal:14, justifyContent:'center', borderColor:'#7AECFF', borderWidth:1,borderRadius:18,backgroundColor:'#030A17'},
  text:{color:UI.text,fontSize:13},
  hint:{color:'#BFE6FF',fontSize:12,textAlign:'center',marginTop:3},
  backdrop:{flex:1,backgroundColor:'rgba(3,10,23,0.78)',paddingHorizontal:18,paddingVertical:30,justifyContent:'center',alignItems:'center'},
  sheet:{maxWidth:430,width:'100%',maxHeight:'86%',flexShrink:1,padding:12,gap:8,backgroundColor:'#06142C',borderRadius:18,borderColor:'rgba(91,108,255,.7)',borderWidth:1},
  heading:{color:UI.text,fontSize:18,padding:5},
  choices:{flexDirection:'row',gap:8},
  choice:{flex:1,minHeight:44,justifyContent:'center',alignItems:'center',borderRadius:10,backgroundColor:'#112641'},
  options:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:4},
  option:{width:'49%',minHeight:44,justifyContent:'center',paddingHorizontal:8,borderRadius:8,backgroundColor:'#0C1D35'},
  active:{backgroundColor:'#0048FF'},
  footer:{flexDirection:'row',gap:8},
})
